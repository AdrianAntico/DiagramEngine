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
                                        border_width=style["border_width"] * factor, shadow=False, radius=0,
                                        fill_opacity=0 if outline_only else 1,
                                        color=style.get("text_color"), font_size=style.get("font_size", 14) * factor),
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


def structure_region_improved(before, after, *, recognized_heading=False):
    """Accept a structural gain only when the same source crop also improves."""
    if before is None or after is None:
        return False
    initial, final = before["edge_disagreement"], after["edge_disagreement"]
    if initial is None or final is None:
        return False
    pixel_gain = before["pixel_error"] - after["pixel_error"]
    if recognized_heading:
        # Outlines of independently read text are meaningful even when a
        # substitute font changes individual pixels throughout the glyphs.
        return final <= initial - .15 and pixel_gain >= -.04
    return ((final < initial - .004 and pixel_gain >= -.003) or
            (final <= initial + .004 and pixel_gain > .0002))


def with_split_expectations(observations, proposal, findings, factor):
    """Compare to independently measured parts while retaining the original scene."""
    by_id = {item["target"]: item for item in findings}
    regions, nodes = [], []
    for region in observations["regions"]:
        finding = by_id.get(region["id"])
        if finding is None:
            regions.append(region)
        else:
            regions.extend({"id": item["id"], "bounds": item["bounds"],
                            "containing_region": region.get("containing_region"), "shape": "rectangle",
                            "fill_color": item["fill_color"], "stroke_color": item["stroke_color"]}
                           for item in finding["parts"])
    for node in proposal["nodes"]:
        finding = by_id.get(node["id"])
        if finding is None:
            nodes.append(node)
        else:
            nodes.extend({"id": item["id"], "shape": "rectangle", "label": "",
                          "parent": node.get("parent"), "fill": item["fill_color"], "border_color": item["stroke_color"],
                          **dict(zip(("x", "y", "width", "height"), _scaled_bounds(item, factor)))}
                         for item in finding["parts"])
    return {**observations, "regions": regions}, {**proposal, "nodes": nodes}


def without_redundant_expectations(observations, proposal, findings):
    identities = {finding["target"] for finding in findings}
    return (
        {**observations, "regions": [row for row in observations["regions"] if row["id"] not in identities]},
        {**proposal, "nodes": [node for node in proposal["nodes"] if node["id"] not in identities]},
    )


def split_discrepancies(document, findings, rendered_observations, match_split, factor):
    nodes, points = _positions(document)
    for item in findings:
        measured = match_split(item, rendered_observations)
        missing = False
        for part in item["parts"]:
            identity = _key(part["id"])
            node = nodes.get(identity)
            if node is None:
                missing = True
                break
            params = node["NodeParams"]
            bounds = [*points[identity], params["width"], params["height"]]
            if (params["shape"] != "rectangle" or
                    max(abs(a - b) for a, b in zip(bounds, _scaled_bounds(part, factor))) > 3 * factor):
                missing = True
                break
        if missing or measured is None:
            yield "incorrect_segmentation", {**item, "id": item["target"]}, None


def heading_action(document, item, factor):
    left, top, width, height = _scaled_bounds(item, factor)
    style = item["style"]
    heading = Node(
        item["id"], item["label"],
        NodeParams=NodeParams(x=left, y=top, width=width, height=height, shape="rectangle"),
        NodeStyleParams=NodeStyleParams(fill_opacity=0, border_width=0, shadow=False, color=style["text_color"],
                                       font_family=style.get("font_family"), font_size=style["font_size"] * factor,
                                       font_weight=style["font_weight"]),
        metadata={"reconstructionUncertainty": "Review the independently recognized page heading."},
    )
    return {
        "kind": "recover_heading", "target": item["id"], "evidence": item,
        "parameters": {"add_nodes": [heading], "protected_edges": [edge["id"] for edge in document["edges"]]},
    }
