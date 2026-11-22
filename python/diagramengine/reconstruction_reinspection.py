"""Reinspect already measured single-pixel shafts to check their direction."""

from collections import Counter, defaultdict
from io import BytesIO
from math import ceil, floor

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


def _confirm_scaled(pairs, originals, observed_strokes, proposal, source_region, width_allowance):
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
                edge["routing"] != "straight" or
                not 1 <= detected["width"] <= 2 * shaft["width"] + width_allowance):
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


def _read_geometry_agreement(image, methods, originals, regions, should_stop, crop=None):
    source_region = {region["id"]: region["bounds"] for region in regions}
    width_by_id = {shaft["id"]: shaft["width"] for shaft in originals.values()}
    results = {}
    for method in methods:
        if should_stop():
            return {}
        try:
            enlarged, strokes, scaled = _read_scaled(image, method)
        except (ValueError, OSError, RuntimeError):
            return {}
        if crop is not None:
            for region in enlarged:
                region["bounds"][0] += crop["x"]
                region["bounds"][1] += crop["y"]
        pairs = _region_pairs(regions, enlarged)
        # Lanczos may add an anti-aliased row on either side of the enlarged
        # core. Accept the extra row only when nearest keeps the exact 2x width.
        width_allowance = 2 if method.name == "LANCZOS" else 1
        matches = _confirm_scaled(pairs, originals, strokes, scaled, source_region, width_allowance)
        if crop is not None:
            for witness in matches.values():
                witness["working_crop"] = crop
        results[method.name.lower()] = matches
    return {identity: {"nearest": nearest, "lanczos": lanczos}
            for identity, nearest in results["nearest"].items()
            if (lanczos := results["lanczos"].get(identity)) is not None
            and (nearest["source"], nearest["target"]) == (lanczos["source"], lanczos["target"])
            and (lanczos["stroke"]["width"] <= 2 * width_by_id[identity] + 1 or
                 nearest["stroke"]["width"] == 2 * width_by_id[identity])}


def _isolated_crop(regions, endpoints, width, height):
    left = max(0, floor(min(x for x, _, _, _ in endpoints)) - 12)
    top = max(0, floor(min(y for _, y, _, _ in endpoints)) - 12)
    right = min(width, ceil(max(x + w for x, _, w, _ in endpoints)) + 12)
    bottom = min(height, ceil(max(y + h for _, y, _, h in endpoints)) + 12)
    w, h = right - left, bottom - top
    if max(w, h) > 480 or w * h > 80_000:
        return None
    for x, y, width, height in regions:
        if x >= right or x + width <= left or y >= bottom or y + height <= top:
            continue
        if x <= left and y <= top and x + width >= right and y + height >= bottom:
            continue
        return None
    return {"x": left, "y": top, "width": w, "height": h}


def _local_agreement(image, methods, originals, regions, should_stop):
    by_id = {region["id"]: region for region in regions}
    candidates = []
    for pair, shaft in originals.items():
        # Use the already observed endpoints and retain their source coordinates.
        # Any partially visible third region makes the crop unsafe to interpret.
        crop = _isolated_crop((region["bounds"] for region in regions if region["id"] not in pair),
                              [by_id[identity]["bounds"] for identity in pair], image.width, image.height)
        if crop is not None:
            candidates.append((crop["width"] * crop["height"], shaft["id"], pair, shaft, crop))
    confirmed = {}
    remaining = 160_000
    for area, _, pair, shaft, crop in sorted(candidates)[:3]:
        if should_stop() or area > remaining:
            break
        remaining -= area
        x, y = crop["x"], crop["y"]
        cropped = image.crop((x, y, x + crop["width"], y + crop["height"]))
        confirmed.update(_read_geometry_agreement(cropped, methods, {pair: shaft},
                                                  [by_id[identity] for identity in pair], should_stop, crop))
    return confirmed


def reinspect_faint_connections(rgb, observations, proposal, should_stop, *, max_width=1):
    """Return corroborated whole-frame or isolated-crop measurements."""
    originals = _shafts(observations, proposal, max_width)
    if not originals or should_stop():
        return []
    _, Image = _raster_dependencies()
    image = Image.fromarray(rgb)
    methods = (Image.Resampling.NEAREST, Image.Resampling.LANCZOS)
    regions = observations["regions"]
    if (image.width * image.height <= 160_000 and max(image.size) <= 650 and
            len(proposal["nodes"]) <= 24 and len(originals) <= 8):
        results = _read_geometry_agreement(image, methods, originals, regions, should_stop)
    else:
        results = _local_agreement(image, methods, originals, regions, should_stop)

    confirmed = []
    factor = observations.get("analysis", {}).get("native_units_per_pixel", 1)
    existing = {edge["id"] for edge in proposal["connections"]}
    for shaft in originals.values():
        identity = shaft["id"]
        witnesses = results.get(identity)
        if witnesses is None:
            continue
        source, target = (witnesses["nearest"][role] for role in ("source", "target"))
        native_id = "refined-" + identity
        if native_id in existing:
            continue
        anchors = {end["region"]: end["anchor"] for end in shaft["ends"]}
        connection = {"id": native_id, "source": source, "target": target, "direction": "directed",
                      "routing": "straight", "arrowhead": "triangle", "source_anchor": anchors[source],
                      "target_anchor": anchors[target], "width": factor * shaft["width"], "color": shaft["color"]}
        confirmed.append({"connection": connection, "origin": shaft, "confirmations": witnesses})
    return confirmed
