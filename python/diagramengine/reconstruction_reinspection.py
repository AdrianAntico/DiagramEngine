"""Reinspect already measured single-pixel shafts to check their direction."""

from collections import Counter, defaultdict
from io import BytesIO

from .image_review import _overlap_fraction
from .raster_reconstruction import _raster_dependencies, observe_image


def _region_pairs(reference, rendered):
    """Admit mutual best footprints clearly separated from the alternatives."""
    forward, reverse = defaultdict(list), defaultdict(list)
    for expected in reference:
        for actual in rendered:
            iou = _overlap_fraction(expected["bounds"], actual["bounds"])
            if iou >= 0.45:
                forward[expected["id"]].append((iou, actual["id"]))
                reverse[actual["id"]].append((iou, expected["id"]))

    def choose(peers):
        ranked = sorted(peers, key=lambda item: item[0], reverse=True)
        if not ranked or (len(ranked) > 1 and ranked[0][0] - ranked[1][0] < 0.10):
            return None
        return ranked[0][1]

    return {source: actual for source, peers in forward.items()
            if (actual := choose(peers)) is not None and choose(reverse[actual]) == source}


def _near_unassigned_text(stroke, boxes, words):
    horizontal = stroke["axis"] == "horizontal"
    endpoints = []
    for end in stroke["ends"]:
        x, y, width, height = boxes[end["region"]]
        anchor = end["anchor"]
        side, offset = anchor["side"], anchor["offset"]
        if horizontal:
            if side not in ("left", "right"):
                return True
            endpoints.append((x + (width if side == "right" else 0), y + height * offset))
        else:
            if side not in ("top", "bottom"):
                return True
            endpoints.append((y + (height if side == "bottom" else 0), x + width * offset))
    (first, near), (last, far) = endpoints
    left, right = sorted((first, last))
    top, bottom = min(near, far) - 8, max(near, far) + 8
    for word in words:
        x, y, width, height = word["bounds"]
        if not horizontal:
            x, y, width, height = y, x, height, width
        if x < right and x + width > left and y < bottom and y + height > top:
            return True
    return False


def _shafts(observations, proposal, max_width):
    nodes = {node["id"]: node for node in proposal["nodes"]}
    boxes = {region["id"]: region["bounds"] for region in observations["regions"]}
    words = [word for word in observations["text"] if word.get("region") is None]
    admitted_pairs = {frozenset((edge["source"], edge["target"])) for edge in proposal["connections"]}
    result = defaultdict(list)
    for stroke in observations["strokes"]:
        if (stroke["proposal_connection"] is not None or not 1 <= stroke["width"] <= max_width or
                stroke["axis"] not in ("horizontal", "vertical")):
            continue
        first, second = stroke["ends"]
        pair = frozenset((first["region"], second["region"]))
        if (len(pair) != 2 or pair in admitted_pairs or
                any(end["arrowhead"] or nodes[end["region"]]["shape"] == "group" for end in stroke["ends"])):
            continue
        if not _near_unassigned_text(stroke, boxes, words):
            result[pair].append(stroke)
    # Without separate proof for each shaft, parallel paths stay unresolved.
    return {pair: strokes[0] for pair, strokes in result.items() if len(strokes) == 1}


def _read_scaled(image, method):
    scaled = image.resize((image.width * 2, image.height * 2), method)
    with BytesIO() as buffer:
        scaled.save(buffer, format="PNG")
        observed, proposal = observe_image(buffer.getvalue(), read_text=False)
    regions = [{**region, "bounds": [value / 2 for value in region["bounds"]]} for region in observed["regions"]]
    strokes = {stroke["proposal_connection"]: stroke for stroke in observed["strokes"]
               if stroke["proposal_connection"] is not None}
    return regions, strokes, proposal


def _match_end(native_region, enlarged_end, by_node, source_region):
    anchor = enlarged_end["anchor"]
    original = source_region[native_region]
    length = original[3] if anchor["side"] in ("left", "right") else original[2]
    return (anchor["side"] == by_node[native_region]["side"] and
            abs(anchor["offset"] - by_node[native_region]["offset"]) * length <= 2)


def _confirm_scaled(pairs, originals, observed_strokes, proposal, source_region):
    reverse = {actual: expected for expected, actual in pairs.items()}
    duplicate_pairs = Counter(
        frozenset((reverse.get(edge["source"]), reverse.get(edge["target"])))
        for edge in proposal["connections"]
    )
    result = {}
    for edge in proposal["connections"]:
        source, target = reverse.get(edge["source"]), reverse.get(edge["target"])
        pair = frozenset((source, target))
        shaft = originals.get(pair)
        if shaft is None or duplicate_pairs[pair] != 1 or edge["direction"] != "directed" or edge["arrowhead"] != "triangle":
            continue
        detected = observed_strokes.get(edge["id"])
        if (detected is None or detected["axis"] != shaft["axis"] or
                edge["routing"] != "straight" or not 1 <= detected["width"] <= 2 * shaft["width"] + 1):
            continue
        by_node = {end["region"]: end["anchor"] for end in shaft["ends"]}
        roles = {reverse.get(end["region"]): end for end in detected["ends"]}
        if set(roles) != pair or roles[source]["arrowhead"] or not roles[target]["arrowhead"]:
            continue
        if any(not _match_end(identity, end, by_node, source_region) for identity, end in roles.items()):
            continue
        result[shaft["id"]] = {"source": source, "target": target, "stroke": detected,
                               "matched_regions": {identity: pairs[identity] for identity in roles}}
    return result


def reinspect_faint_connections(rgb, observations, proposal, should_stop, *, max_width=1):
    """Return confirmations separately from the immutable original description."""
    height, width = rgb.shape[:2]
    if width * height > 160_000 or max(width, height) > 650 or len(proposal["nodes"]) > 24:
        return []
    originals = _shafts(observations, proposal, max_width)
    if not 1 <= len(originals) <= 8 or should_stop():
        return []

    _, Image = _raster_dependencies()
    image = Image.fromarray(rgb)
    source_region = {region["id"]: region["bounds"] for region in observations["regions"]}
    results = {}
    for method in (Image.Resampling.NEAREST, Image.Resampling.LANCZOS):
        if should_stop():
            return []
        try:
            regions, strokes, scaled = _read_scaled(image, method)
        except (ValueError, OSError, RuntimeError):
            return []
        pairs = _region_pairs(observations["regions"], regions)
        results[method.name.lower()] = _confirm_scaled(pairs, originals, strokes, scaled, source_region)

    confirmed = []
    factor = observations.get("analysis", {}).get("native_units_per_pixel", 1)
    existing = {edge["id"] for edge in proposal["connections"]}
    for shaft in originals.values():
        identity = shaft["id"]
        nearest = results["nearest"].get(identity)
        lanczos = results["lanczos"].get(identity)
        if nearest is None or lanczos is None:
            continue
        source, target = nearest["source"], nearest["target"]
        if (source, target) != (lanczos["source"], lanczos["target"]):
            continue
        native_id = "refined-" + identity
        if native_id in existing:
            continue
        anchors = {end["region"]: end["anchor"] for end in shaft["ends"]}
        connection = {"id": native_id, "source": source, "target": target, "direction": "directed",
                      "routing": "straight", "arrowhead": "triangle", "source_anchor": anchors[source],
                      "target_anchor": anchors[target], "width": factor * shaft["width"], "color": shaft["color"]}
        confirmed.append({"connection": connection, "origin": shaft,
                          "confirmations": {"nearest": nearest, "lanczos": lanczos}})
    return confirmed
