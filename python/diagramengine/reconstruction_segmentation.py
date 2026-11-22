"""Reinspect a fused raster frame for independently bounded cards."""

from . import _key
from .raster_reconstruction import _raster_dependencies
from .reconstruction_structure_patch import _world_positions


def _extent(bounds):
    left, top, width, height = bounds
    return left, top, left + width, top + height


def _intersects(first, second):
    a, b, c, d = _extent(first)
    x, y, right, bottom = _extent(second)
    return a < right and x < c and b < bottom and y < d


def _contains(outer, inner):
    a, b, c, d = _extent(outer)
    x, y, right, bottom = _extent(inner)
    return a < x and b < y and right < c and bottom < d


def _paint(pixels, np):
    return np.rint(np.median(pixels.reshape(-1, 3), axis=0)).astype(np.int16)


def _matches(pixels, paint, np, tolerance=8):
    return np.max(np.abs(pixels - paint), axis=-1) <= tolerance


def _palette_distance(first, second, np):
    return int(np.max(np.abs(first - second)))


def _hex(paint):
    return "#" + "".join(f"{value:02x}" for value in paint)


def _card(rgb, left, top, right, bottom, ruled, np):
    horizontal = rgb[ruled[0]:ruled[1] + 1, left + 3:right - 2]
    rim = _paint(horizontal, np)
    if _matches(horizontal, rim, np).mean() < .90:
        return None
    samples = (
        rgb[top, left + 3:right - 2],
        rgb[bottom, left + 3:right - 2],
        rgb[top + 3:bottom - 2, left:left + 3],
        rgb[top + 3:bottom - 2, right - 2:right + 1],
    )
    borders = [_matches(sample, rim, np) for sample in samples]
    if any((border if border.ndim == 1 else border.any(axis=1)).mean() < .90 for border in borders):
        return None
    interior = rgb[top + 5:bottom - 4, left + 5:right - 4]
    fill = _paint(interior, np)
    if _matches(interior, fill, np).mean() < .90 or _palette_distance(fill, rim, np) < 45:
        return None
    return rim, fill


def _witness(rgb, bounds, rules, np):
    left, top, right, bottom = _extent(bounds)
    upper, lower = rules
    # A color break inside one shared outline is insufficient. Locate the
    # full background gutter between two distinct closed card boundaries.
    gap_start, gap_end = upper[1] + 1, lower[0]
    if not (2 <= gap_end - gap_start <= 12 and
            upper[1] - top >= 30 and bottom - lower[0] >= 30 and
            left >= 5 and right + 5 < rgb.shape[1]):
        return None
    gutter = rgb[gap_start:gap_end, left + 3:right - 2]
    background = _paint(gutter, np)
    shoulders = (rgb[gap_start:gap_end, left - 5:left - 2],
                 rgb[gap_start:gap_end, right + 3:right + 6])
    if _matches(gutter, background, np).mean() < .96 or any(
        _matches(shoulder, background, np).mean() < .95 for shoulder in shoulders
    ):
        return None
    first = _card(rgb, left, top, right, upper[1], upper, np)
    second = _card(rgb, left, lower[0], right, bottom, lower, np)
    if first is None or second is None:
        return None
    if (_palette_distance(first[0], second[0], np) < 26 or
            _palette_distance(first[1], second[1], np) < 24 or
            min(_palette_distance(fill, background, np) for _, fill in (first, second)) < 24):
        return None
    return first, second, [left + 3, gap_start, right - left - 5, gap_end - gap_start]


def identify_splits(rgb, observations, proposal, should_stop=lambda: False):
    """Find bounded evidence where one raster hypothesis fused two stacked cards."""
    nodes = {node["id"]: node for node in proposal["nodes"]}
    regions = observations["regions"]
    attached = {edge[role] for edge in proposal["connections"] for role in ("source", "target")}
    candidates = {end["region"] for stroke in observations["strokes"] for end in stroke.get("ends", ())}
    results = []
    np, _ = _raster_dependencies()
    for region in regions:
        if should_stop():
            break
        identity, bounds = region["id"], region["bounds"]
        node = nodes.get(identity)
        rules = region.get("horizontal_rules", ())
        if (len(rules) != 2 or node is None or node.get("shape") != "rectangle" or node.get("label")
                or node.get("content") or identity in attached or identity in candidates):
            continue
        if (any(_intersects(bounds, reading["bounds"]) for reading in observations["text"]) or
                any(other["id"] != identity and _intersects(bounds, other["bounds"])
                    and not _contains(other["bounds"], bounds) for other in regions)):
            continue
        if any(not 1 <= stop - start + 1 <= 5 for start, stop in rules):
            continue
        match = _witness(rgb, bounds, rules, np)
        if match is None:
            continue
        first, second, gutter = match
        upper, lower = rules
        x, y, width, height = bounds
        other_id = f"node-{x}-{lower[0]}"
        if other_id in nodes:
            continue
        parts = [
            {"id": part, "bounds": [x, top, width, bottom - top], "fill_color": _hex(fill),
             "stroke_color": _hex(rim), "border_width": rule[1] - rule[0] + 1}
            for part, top, bottom, rule, (rim, fill) in (
                (identity, y, upper[1], upper, first),
                (other_id, lower[0], y + height, lower, second),
            )
        ]
        results.append({"kind": "split_rectangle", "target": identity, "bounds": list(bounds),
                        "parts": parts, "gutter": gutter, "horizontal_rules": [list(rule) for rule in rules]})
    return results


def split_plan(document, finding, *, native_units_per_pixel=1):
    """Retain the original identity on the first card and add its measured peer."""
    nodes = {_key(node["id"]): node for node in document["nodes"]}
    key = _key(finding["target"])
    existing = nodes.get(key)
    if (existing is None or existing["label"] or existing["ports"] or existing["ImageParams"]["src"]
            or existing["NodeContentParams"]["kind"] != "plain"):
        return None
    geometry = existing["NodeParams"]
    left, top, width, height = (value * native_units_per_pixel for value in finding["bounds"])
    if (geometry["shape"] != "rectangle" or (geometry["width"], geometry["height"]) != (width, height)
            or _world_positions(nodes)[key] != (left, top) or any(
                _key(edge[role]) == key for edge in document["edges"] for role in ("source", "target")
            )):
        return None
    upper, lower = finding["parts"]
    if _key(lower["id"]) in nodes:
        return None
    proposals = []
    for part in (upper, lower):
        x, y, width, height = (value * native_units_per_pixel for value in part["bounds"])
        proposals.append({**existing, "id": part["id"],
                          "NodeParams": {**geometry, "x": geometry["x"] + x - left,
                                         "y": geometry["y"] + y - top,
                                         "width": width, "height": height},
                          "NodeStyleParams": {**existing["NodeStyleParams"], "fill": part["fill_color"],
                                              "border_color": part["stroke_color"],
                                              "border_width": part["border_width"] * native_units_per_pixel},
                          "metadata": {**existing["metadata"],
                                       "reconstructionUncertainty": "Review the independently measured card boundary.",
                                       "reconstructionSplit": {"source_region": existing["id"],
                                                               "bounds": part["bounds"], "gutter": finding["gutter"]}}})
    return {"replace_nodes": proposals[:1], "add_nodes": proposals[1:]}


def split_render_evidence(finding, rendered_observations):
    """Find two independently measured matching outlines in a candidate render."""
    regions = rendered_observations["regions"]
    def matches_box(expected, actual):
        return max(abs(a - b) for a, b in zip(_extent(expected), _extent(actual))) <= 3

    if any(matches_box(finding["bounds"], region["bounds"]) for region in regions):
        return None
    matches = [
        [region["id"] for region in regions
         if region.get("shape", "rectangle") == "rectangle"
         and matches_box(part["bounds"], region["bounds"])]
        for part in finding["parts"]
    ]
    if all(len(group) == 1 for group in matches) and matches[0] != matches[1]:
        return [group[0] for group in matches]
    return None
