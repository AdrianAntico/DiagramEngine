"""Prepare detached native-frame evidence for manually reviewed crossing strands."""

from copy import deepcopy

from . import _key
from .reconstruction import _ANCHOR, _CONNECTION, _IDENTITY, _check
from .reconstruction_feedback import stable_digest
from .reconstruction_render import _frame
from .reconstruction_structure import _positions


_FRAME_FIELDS = {"width", "height", "native_units_per_pixel"}


def _review_frame(frame, coordinate_frame):
    if (not isinstance(frame, dict) or set(frame) != _FRAME_FIELDS or
            not isinstance(coordinate_frame, dict) or
            coordinate_frame.get("space") not in ("source_pixels", "rectified_pixels") or
            coordinate_frame.get("origin") != "top_left" or
            any(coordinate_frame.get(key) != frame[key] for key in _FRAME_FIELDS)):
        return None
    scene_frame = {key: coordinate_frame.get(key) for key in _FRAME_FIELDS}
    try:
        _frame(frame)
        _frame(scene_frame)
    except ValueError:
        return None
    return {key: coordinate_frame[key] for key in ("space", "origin", "width", "height", "native_units_per_pixel")}


def _strand_evidence(strand, frame, nodes, positions):
    if not isinstance(strand, dict):
        return None
    ends, original = strand.get("ends"), strand.get("path")
    if (not isinstance(ends, list) or len(ends) != 2 or
            not isinstance(original, list) or not 2 <= len(original) <= 66):
        return None
    try:
        for end in ends:
            if not isinstance(end, dict) or type(end.get("arrowhead")) is not bool:
                return None
            _check(end.get("region"), _IDENTITY, "crossing.endpoint")
            _check(end.get("anchor"), _ANCHOR, "crossing.anchor")
        first, last = ends
        start, stop = (_key(end["region"]) for end in ends)
        if start == stop or start not in nodes or stop not in nodes:
            return None
        if not (first["arrowhead"] or last["arrowhead"]):
            return None
        width, height = frame["width"], frame["height"]
        if not all(isinstance(point, list) and len(point) == 2 and
                   type(point[0]) in (int, float) and type(point[1]) in (int, float) and
                   0 <= point[0] <= width and 0 <= point[1] <= height for point in original):
            return None
        if not all((x == nx) != (y == ny) for (x, y), (nx, ny) in zip(original, original[1:])):
            return None
        scale = frame["native_units_per_pixel"]
        weight = strand.get("width")
        if type(weight) not in (int, float):
            return None
        path = [[x * scale, y * scale] for x, y in original]
        bidirectional = first["arrowhead"] and last["arrowhead"]
        # A strand can appear in several findings. Use the same direction
        # and ordered path for its identity regardless of the local crossing.
        if first["arrowhead"] and (not bidirectional or start > stop):
            first, last, start, stop = last, first, stop, start
            path.reverse()
        connection = {
            "id": "review-strand",
            "source": nodes[start]["id"], "target": nodes[stop]["id"],
            "source_anchor": deepcopy(first["anchor"]), "target_anchor": deepcopy(last["anchor"]),
            "direction": "bidirectional" if bidirectional else "directed",
            "routing": "orthogonal" if len(path) > 2 else "straight",
            "waypoints": path[1:-1], "width": weight * scale, "color": strand.get("color"),
        }
        _check(connection, _CONNECTION, "crossing.connection")
        identity = "review-strand-" + stable_digest([frame, connection, path])[:24]
        connection["id"] = identity
    except ValueError:
        return None

    def endpoint(key):
        node = nodes[key]
        style = node["NodeStyleParams"]
        return {"id": node["id"], "world_position": list(positions[key]),
                "NodeParams": deepcopy(node["NodeParams"]),
                "outline_style": {field: style[field] for field in ("radius", "border_width")}}

    return {
        "id": identity, "connection": connection, "path": path, "frame": frame.copy(),
        "endpoints": {"source": endpoint(start), "target": endpoint(stop)},
    }


def crossing_review_ledger(ledger, document, frame, coordinate_frame):
    """Add review choices to the report. The native document stays untouched."""
    if not any(item.get("code") == "source_crossing_unresolved" for item in ledger):
        return ledger
    frame = _review_frame(frame, coordinate_frame)
    nodes, positions = _positions(document) if frame is not None else ({}, {})
    report = []
    for item in ledger:
        if item.get("code") != "source_crossing_unresolved":
            report.append(item)
            continue
        candidates = {}
        if frame is not None:
            evidence = item.get("source_evidence")
            strands = evidence.get("straight_through") if isinstance(evidence, dict) else None
            if isinstance(strands, list) and 1 <= len(strands) <= 2:
                for strand in strands:
                    candidate = _strand_evidence(strand, frame, nodes, positions)
                    if candidate is not None:
                        if evidence.get("kind") == "unresolved_short_terminal_crossing":
                            candidate["arrowhead"] = "arrow"
                        candidates[candidate["id"]] = candidate
        review = ({"status": "requires_confirmation", "candidates": list(candidates.values())} if candidates else
                  {"status": "unavailable", "reason": "invalid_source_frame" if frame is None else "unverified_strands"})
        report.append({**item, "crossing_review": review})
    return report
