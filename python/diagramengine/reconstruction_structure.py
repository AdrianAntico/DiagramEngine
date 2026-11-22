"""Compare recovered enclosure hypotheses with native hierarchy and painted rails."""

from . import Node, NodeParams, NodeStyleParams, _key


def _positions(document):
    nodes = {_key(node["id"]): node for node in document["nodes"]}
    points = {_key(None): (0, 0)}

    def position(identity):
        if identity not in points:
            params = nodes[identity]["NodeParams"]
            x, y = position(_key(params["parent"]))
            points[identity] = (x + params["x"], y + params["y"])
        return points[identity]

    for identity in nodes:
        position(identity)
    return nodes, points


def _scaled_bounds(item, factor):
    return [value * factor for value in item["bounds"]]


def _recover_group(item, origin, factor, outline_only):
    left, top, width, height = _scaled_bounds(item, factor)
    style = item["style"]
    return Node(
        item["id"], item["label"],
        NodeParams=NodeParams(x=left - origin[0], y=top - origin[1], width=width, height=height,
                              shape="group", parent=item["parent"]),
        NodeStyleParams=NodeStyleParams(fill=style["fill"], border_color=style["border_color"],
                                        border_width=style["border_width"], shadow=False, radius=0,
                                        fill_opacity=0 if outline_only else 1,
                                        color=style.get("text_color"), font_size=style.get("font_size", 14)),
        metadata={"reconstructionUncertainty": "Review the recovered frame and the shapes it encloses."},
    )


def enclosure_actions(document, hypotheses, unresolved, factor, *, outline_only=False):
    """Create one closed parent/child insertion plan for each missing enclosure tree."""
    nodes, points = _positions(document)
    candidates = {item["id"]: item for item in hypotheses if item["id"] in unresolved}
    for identity, candidate in candidates.items():
        parent = candidate["parent"]
        if (_key(identity) in nodes or parent in candidates or _key(parent) not in points):
            continue
        pending = [identity]
        additions, children, covered = [], [], []
        valid = True
        while pending:
            identity_here = pending.pop()
            item = candidates[identity_here]
            owner = item["parent"]
            origin = points.get(_key(owner))
            if origin is None:
                origin = _scaled_bounds(candidates[owner], factor)[:2]
            additions.append(_recover_group(item, origin, factor, outline_only))
            covered.append(identity_here)
            for child in item["children"]:
                if child in candidates:
                    pending.append(child)
                elif _key(child) in nodes:
                    children.append((child, identity_here))
                else:
                    valid = False
        if valid and children:
            yield {
                "kind": "recover_enclosure", "target": candidate["id"],
                "parameters": {"add_nodes": additions, "reparent": children,
                               "protected_nodes": [child for child, _ in children],
                               "protected_edges": [edge["id"] for edge in document["edges"]]},
                "evidence": {"bounds": candidate["bounds"], "enclosures": covered,
                             "appearance": "outline_only" if outline_only else "measured_fill"},
            }


def _matching_enclosure(hypotheses, bounds):
    for item in hypotheses:
        x, y, width, height = item["bounds"]
        rx, ry, rw, rh = bounds
        if max(abs(x - rx), abs(y - ry), abs(x + width - rx - rw), abs(y + height - ry - rh)) <= 5:
            return item["id"]
    return None


def omit_added_enclosures(hypotheses, document, observations):
    """Leave confirmed new rails out of the first-pass outline match.

    The new enclosures are measured separately. Original contained observations
    retain their original scope in the existing comparator.
    """
    native_ids = {node["id"] for node in document["nodes"]}
    active = [item for item in hypotheses if item["id"] in native_ids]
    if not active:
        return observations
    matched = {
        region["id"]: region.get("containing_region")
        for region in observations["regions"]
        if _matching_enclosure(active, region["bounds"]) is not None
    }
    if not matched:
        return observations

    def original_parent(region):
        parent = region.get("containing_region")
        while parent in matched:
            parent = matched[parent]
        return parent

    return {**observations, "regions": [
        {**region, "containing_region": original_parent(region)}
        for region in observations["regions"] if region["id"] not in matched
    ]}


def _rail_coverage(image, item, np):
    x, y, width, height = item["bounds"]
    right, bottom = x + width, y + height
    if x < 5 or y < 5 or right + 5 > image.shape[1] or bottom + 5 > image.shape[0]:
        return None
    paint = item["style"]["border_color"]
    color = [int(paint[index:index + 2], 16) for index in (1, 3, 5)]
    fill = [int(item["style"]["fill"][index:index + 2], 16) for index in (1, 3, 5)]
    # Group strokes are attenuated by the native SVG group opacity. A
    # low-contrast source frame still needs an independent painted rail.
    minimum_contrast = max(8, min(22, max(abs(a - b) for a, b in zip(color, fill)) * .42))
    rail_support = []
    for view, first, last, start, stop in (
        (image, y, bottom, x, right), (image.transpose(1, 0, 2), x, right, y, bottom),
    ):
        trim = max(5, round((stop - start) * .06))
        for rail in (first, last):
            slot = view[rail - 4:rail + 5, start + trim:stop - trim]
            color_distance = np.abs(np.subtract(slot, color, dtype=np.int16)).max(axis=2)
            contrast = np.abs(np.subtract(slot[1:], slot[:-1], dtype=np.int16)).max(axis=2)
            rail_support.append(float(((color_distance.min(axis=0) <= 56) &
                                       (contrast.max(axis=0) >= minimum_contrast)).mean()))
    return rail_support


def enclosure_discrepancies(document, hypotheses, rendered_rgb, np, factor):
    """Identify a missing native group separately from a bad rendering of that group."""
    nodes, points = _positions(document)
    for item in hypotheses:
        node = nodes.get(_key(item["id"]))
        if node is None:
            yield "enclosure_missing", item, None
            continue
        params = node["NodeParams"]
        measured = [*points[_key(item["id"])], params["width"], params["height"]]
        if (params["shape"] != "group" or params["parent"] != item["parent"] or
                measured != _scaled_bounds(item, factor) or
                any(_key(child) not in nodes or nodes[_key(child)]["NodeParams"]["parent"] != item["id"]
                    for child in item["children"])):
            yield "enclosure_membership_unverified", item, {"native_bounds": measured}
            continue
        coverage = _rail_coverage(rendered_rgb, item, np)
        if coverage is None or min(coverage) < .62:
            yield "enclosure_render_unverified", item, {"rail_coverage": coverage}


def enclosure_improved(before, after):
    """Accept a structural gain only when the same source crop also improves."""
    if before is None or after is None:
        return False
    initial, final = before["edge_disagreement"], after["edge_disagreement"]
    if initial is None or final is None:
        return False
    pixel_gain = before["pixel_error"] - after["pixel_error"]
    return ((final < initial - .004 and pixel_gain >= -.003) or
            (final <= initial + .004 and pixel_gain > .0002))
