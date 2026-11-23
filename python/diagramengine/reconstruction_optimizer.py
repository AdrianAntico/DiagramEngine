"""Bounded, evidence-driven refinements of one editable native reconstruction."""

from collections import Counter, defaultdict
from copy import deepcopy
from dataclasses import dataclass
from hashlib import sha256
from io import BytesIO
from math import ceil, hypot, isfinite
from statistics import median
from time import monotonic

from . import Edge, EdgeParams, EdgeStyleParams, NodeParams, NodeStyleParams, Open, Port, Update, _key
from .reconstruction_feedback import IssueHistory, action_region, compare_region, issue_id, stable_digest
from .raster_reconstruction import (
    _decode_raster, _prepare_reference, _raster_dependencies, observe_image,
)
from .raster_typography import ellipse_label_limit
from .reconstruction import reconstruct
from .reconstruction_headings import match_heading, observe_headings
from .reconstruction_redundant_frames import (
    identify_redundant_frames, retirement_plan, retirement_render_evidence,
)
from .reconstruction_reinspection import _region_pairs, reinspect_faint_connections
from .reconstruction_scene import build_source_scene, enrich_source_scene
from .reconstruction_segmentation import identify_splits, split_plan, split_render_evidence
from .reconstruction_structure import (
    enclosure_actions, enclosure_discrepancies, heading_action, omit_added_enclosures,
    split_discrepancies, structure_region_improved, with_split_expectations, without_redundant_expectations,
)
from .reconstruction_structure_patch import apply_structure
from .reconstruction_structure_source import observe_structure


# Perception includes OCR and several contour searches. Keep repeated full-frame
# work bounded separately from the limits for a one-pass reconstruction.
_FEEDBACK_MAX_PIXELS = 2_000_000
_FEEDBACK_MAX_OBJECTS = 300
_GEOMETRY = ("x", "y", "width", "height")
_STRUCTURAL_ACTIONS = {"recover_enclosure", "recover_heading", "split_rectangle", "remove_redundant_frame"}


@dataclass
class _Assessment:
    ledger: list
    issues: set
    matches: dict
    label_metrics: dict
    arrow_metrics: dict
    unmatched_connections: dict
    curved_routes: dict
    caption_metrics: dict
    text_witnesses: dict
    retained_text: tuple
    score: dict


def _corners(box):
    x, y, w, h = box
    return x, y, x + w, y + h


def _pixel_evidence(region):
    return {"region": region["id"], "bounds": region["bounds"]}


def _normalized_text(value):
    return " ".join(value.split())


def _relationship(edge, identities=None):
    a, b = (edge[k] for k in ("source", "target"))
    if identities is not None:
        a, b = (identities.get(k) for k in (a, b))
        if a is None or b is None:
            return None
    a, b = _key(a), _key(b)
    direction = edge["direction"]
    endpoints = (a, b) if direction == "directed" else tuple(sorted((a, b)))
    return direction, endpoints


def _color_distance(first, second):
    return sum(abs(int(first[i:i + 2], 16) - int(second[i:i + 2], 16))
               for i in (1, 3, 5)) / (3 * 255)


def _text_by_region(observations):
    regions = defaultdict(list)
    for word in observations["text"]:
        if word.get("region") is not None and word["bounds"][2] > 0 and word["bounds"][3] > 0:
            regions[word["region"]].append(word)
    return regions


def _text_footprint(expected, actual, label):
    """Measure comparable OCR glyphs without competing transcriptions."""
    if len(expected) != len(actual) or not 1 <= len(expected) <= 20:
        return None
    one, two = (sorted(rows, key=lambda item: (item["line"], item["bounds"][0])) for rows in (expected, actual))
    if (" ".join(row["text"] for row in one) != label or
            [row["text"] for row in one] != [row["text"] for row in two]):
        return None
    return tuple((median(row.get("glyph_height", row["bounds"][3]) for row in words),
                  len({row["line"] for row in words}))
                 for words in (one, two))


def _text_witness(region, words):
    if not words or region["bounds"][2] * region["bounds"][3] > 180_000:
        return None
    # Connector markers and antialiasing can touch a border. Keep every glyph
    # and the complete shape interior in the comparison, excluding that border.
    x, y, right, bottom = map(round, _corners(region["bounds"]))
    core = (x + 3, y + 3, right - 3, bottom - 3)
    if core[0] < 0 or core[1] < 0 or not all(
            left >= core[0] and top >= core[1] and right <= core[2] and bottom <= core[3]
            for left, top, right, bottom in (_corners(word["bounds"]) for word in words)):
        return None
    return tuple(region["bounds"]), core, words


def _unchanged_text(witness, region, before, after):
    if witness is None or witness[0] != tuple(region["bounds"]):
        return None
    _, (left, top, right, bottom), words = witness
    if right > after.shape[1] or bottom > after.shape[0]:
        return None
    return words if (before[top:bottom, left:right] == after[top:bottom, left:right]).all() else None


def _arrow_span(stroke, regions, rgb):
    """Measure the last wide cross-section of a known straight solid arrow."""
    if stroke is None or stroke["axis"] not in ("horizontal", "vertical"):
        return None
    if any(name in stroke for name in ("hollow_head", "filled_block_arrow", "dash_pattern", "color_crossing")):
        return None
    heads = [end for end in stroke["ends"] if end["arrowhead"]]
    if len(heads) != 1:
        return None
    end = heads[0]
    region, anchor = regions.get(end["region"]), end["anchor"]
    side = anchor["side"]
    horizontal = side in ("left", "right")
    if region is None or horizontal != (stroke["axis"] == "horizontal"):
        return None
    x, y, width, height = region["bounds"]
    offset = anchor["offset"]
    if horizontal:
        tip, center = round(x + (width if side == "right" else 0)), round(y + height * offset)
    else:
        tip, center = round(y + (height if side == "bottom" else 0)), round(x + width * offset)
    direction = 1 if side in ("right", "bottom") else -1
    shaft = ceil(stroke["width"])
    color = [int(stroke["color"][index:index + 2], 16) for index in (1, 3, 5)]
    if not 1 <= shaft <= 8:
        return None
    window = rgb.transpose(1, 0, 2) if horizontal else rgb
    if not 18 <= center < window.shape[1] - 18:
        return None
    broad = []
    for distance in range(2, 33):
        coord = tip + direction * distance
        if not 0 <= coord < window.shape[0]:
            break
        row = window[coord, center - 18:center + 19].astype("int16")
        ink = (abs(row - color).max(axis=1) <= 32).tolist()
        if not ink[18]:
            continue
        left = 18
        right = 18
        while left > 0 and ink[left - 1]:
            left -= 1
        while right < 36 and ink[right + 1]:
            right += 1
        if shaft + 2 <= right - left + 1 < 35:
            broad.append(distance)
    if (len(broad) >= 3 and broad[0] <= 9 and broad[-1] < 32 and
            broad[-1] - broad[0] + 1 == len(broad)):
        return broad[-1] + 1
    return None


def _caption_alignment(expected, actual, label):
    if not expected or not actual or not label:
        return None
    boxes = []
    for stroke in (expected, actual):
        caption = stroke.get("caption")
        if caption is None or _normalized_text(caption["text"]) != label:
            return None
        left, top, right, bottom = caption["plate"]
        boxes.append((left, top, right, bottom))
    source, rendered = boxes
    delta = tuple((source[axis] + source[axis + 2] - rendered[axis] - rendered[axis + 2]) / 2 for axis in (0, 1))
    left, top = min(source[0], rendered[0]), min(source[1], rendered[1])
    right, bottom = max(source[2], rendered[2]), max(source[3], rendered[3])
    return delta, [left, top, right - left, bottom - top]


def _assess(observations, proposal, rendered_observations, rendered_proposal, pixel_error, reference_rgb, rendered_rgb,
            *, previous=None, previous_rgb=None, structure_issues=()):
    source = {item["id"]: item for item in observations["regions"]}
    rendered = {item["id"]: item for item in rendered_observations["regions"]}
    expected_nodes = {item["id"]: item for item in proposal["nodes"]}
    actual_nodes = {item["id"]: item for item in rendered_proposal["nodes"]}
    pairs = _region_pairs(source.values(), rendered.values())
    reversed_pairs = {render_id: source_id for source_id, render_id in pairs.items()}
    ledger, issues, matches = [], set(), {}
    source_text, rendered_text = _text_by_region(observations), _text_by_region(rendered_observations)
    typography, arrows, unmatched_connections, curved_routes, captions = {}, {}, {}, {}, {}
    text_witnesses, retained_text = {}, []
    geometry = style = label_error = arrow_error = caption_error = 0.0

    def record(code, severity, kind=None, identity=None, source_evidence=None, rendered_evidence=None, *,
               structural_key=None):
        target = None if identity is None else {"kind": kind, "id": identity}
        ledger.append({"id": issue_id(code, target, source_evidence, rendered_evidence, structural_key),
                       "code": code, "severity": severity, "target": target,
                       "confidence": "matched_evidence" if source_evidence and rendered_evidence else "unconfirmed",
                       "source_evidence": source_evidence, "rendered_evidence": rendered_evidence})
        if severity == "structure":
            issues.add((code, kind, _key(identity) if identity is not None else structural_key))

    for identity, region in source.items():
        evidence = _pixel_evidence(region)
        actual_id = pairs.get(identity)
        if actual_id is None:
            record("region_unmatched", "structure", "node", identity, evidence)
            continue
        actual = rendered[actual_id]
        measured = _pixel_evidence(actual)
        matches[identity] = (region, actual)
        expected_node, actual_node = expected_nodes[identity], actual_nodes[actual_id]
        if expected_node["shape"] != actual_node["shape"]:
            record("shape_differs", "structure", "node", identity,
                   {**evidence, "shape": expected_node["shape"]}, {**measured, "shape": actual_node["shape"]})
        parent = region.get("containing_region")
        actual_parent = actual.get("containing_region")
        if (actual_parent is not None and actual_parent not in reversed_pairs) or reversed_pairs.get(actual_parent) != parent:
            record("grouping_differs", "structure", "node", identity,
                   {**evidence, "parent": parent}, {**measured, "parent": actual_parent})
        label = _normalized_text(expected_node["label"])
        actual_label = _normalized_text(actual_node["label"])
        readings = rendered_text[actual_id]
        if label and label != actual_label and previous is not None:
            unchanged = _unchanged_text(previous.text_witnesses.get(identity), actual, previous_rgb, rendered_rgb)
            if unchanged is not None:
                # Exact pixels corroborate an earlier matching read even when a
                # different surrounding connector changes the full-frame OCR.
                actual_label, readings = label, unchanged
                retained_text.append(identity)
        if label != actual_label:
            # OCR is evidence about rendered text legibility, not authority to
            # overwrite a once-compiled label with a competing transcription.
            record("rendered_text_differs" if label else "source_text_unresolved",
                   "structure" if label else "review", "node", identity,
                   {**evidence, "label": label}, {**measured, "label": actual_label})
        elif label and not expected_node.get("content") and expected_node["shape"] != "group":
            footprints = _text_footprint(source_text[identity], readings, label)
            if footprints:
                witness = _text_witness(actual, readings)
                if witness is not None:
                    text_witnesses[identity] = witness
            if footprints and min(height for height, _ in footprints) >= 4:
                typography[identity] = footprints
                (source_height, source_lines), (actual_height, actual_lines) = footprints
                discrepancy = abs(source_height - actual_height)
                label_error += discrepancy + 4 * abs(source_lines - actual_lines)
                if discrepancy >= 1 or source_lines != actual_lines:
                    record("glyph_footprint_differs", "geometry", "node", identity,
                           {**evidence, "glyph_height": source_height, "lines": source_lines},
                           {**measured, "glyph_height": actual_height, "lines": actual_lines})
        box_error = sum(abs(a - b) for a, b in zip(_corners(region["bounds"]), _corners(actual["bounds"]))) / 4
        geometry += box_error
        if box_error > 0.75:
            record("outline_bounds_differ", "geometry", "node", identity, evidence, measured)
        for field in ("fill_color", "stroke_color"):
            one, two = region.get(field), actual.get(field)
            if one and two:
                difference = _color_distance(one, two)
                style += difference
                if difference > 0.02:
                    record(field + "_differs", "style", "node", identity,
                           {**evidence, field: one}, {**measured, field: two})
    for identity, region in rendered.items():
        if identity not in reversed_pairs:
            record("extra_rendered_region", "structure", rendered_evidence=_pixel_evidence(region),
                   structural_key=identity)

    # Compare topology in the matched source identity namespace. Consume the
    # measured occurrences so identical endpoints cannot confirm every parallel edge.
    rendered_relationships = defaultdict(list)
    for edge in rendered_proposal["connections"]:
        rendered_relationships[_relationship(edge, reversed_pairs)].append(edge)
    strokes = {item["proposal_connection"]: item for item in observations["strokes"]
               if item.get("proposal_connection") is not None}
    actual_strokes = {item["proposal_connection"]: item for item in rendered_observations["strokes"]
                      if item.get("proposal_connection") is not None}
    expected_relationships = Counter(_relationship(edge) for edge in proposal["connections"])
    rendered_counts = {kind: len(edges) for kind, edges in rendered_relationships.items()}
    exact_connections = {}
    # Opposite direction is a residual disagreement. It cannot consume an exact
    # occurrence belonging to another, possibly antiparallel, source edge.
    for edge in proposal["connections"]:
        peers = rendered_relationships[_relationship(edge)]
        if peers:
            exact_connections[edge["id"]] = peers.pop(0)
    missing_pairs = Counter(frozenset(_relationship(edge)[1]) for edge in proposal["connections"]
                            if edge["id"] not in exact_connections)
    for edge in proposal["connections"]:
        identity = edge["id"]
        relationship = _relationship(edge)
        evidence = {"connection": edge, "stroke": strokes.get(identity)}
        actual = exact_connections.get(identity)
        if actual is None:
            _, (a, b) = relationship
            counterparts = [key for key, values in rendered_relationships.items() if key is not None and values
                            and frozenset(key[1]) == frozenset((a, b))]
            if (missing_pairs[frozenset((a, b))] == 1 and len(counterparts) == 1 and
                    len(rendered_relationships[counterparts[0]]) == 1):
                counterpart = rendered_relationships[counterparts[0]].pop()
                record("connection_direction_differs", "structure", "edge", identity, evidence,
                       {"connection": counterpart, "stroke": actual_strokes.get(counterpart["id"])})
            else:
                record("connection_unmatched", "structure", "edge", identity, evidence)
                if edge["source"] in pairs and edge["target"] in pairs and strokes.get(identity):
                    unmatched_connections[identity] = evidence
            continue
        unique = rendered_counts[relationship] == expected_relationships[relationship] == 1
        detected = {"connection": actual, "stroke": actual_strokes.get(actual["id"])}
        stroke = evidence["stroke"]
        if (unique and stroke and detected["stroke"] and stroke.get("axis") == "curved" and
                len(stroke.get("path", ())) >= 4 and not any(
                    tag in stroke for tag in ("dash_pattern", "color_crossing", "caption"))):
            curved_routes[identity] = evidence
        if unique:
            alignment = _caption_alignment(stroke, detected["stroke"], _normalized_text(edge.get("label", "")))
            if alignment is not None:
                delta, bounds = alignment
                caption_error += hypot(*delta)
                captions[identity] = (delta, {**evidence, "bounds": bounds})
                if hypot(*delta) >= 2:
                    record("caption_position_differs", "geometry", "edge", identity,
                           {**evidence, "bounds": bounds}, detected)
        if unique and edge.get("arrowhead") == actual.get("arrowhead") == "triangle":
            expected_span = _arrow_span(evidence["stroke"], source, reference_rgb)
            observed_span = _arrow_span(detected["stroke"], rendered, rendered_rgb)
            if expected_span is not None and observed_span is not None:
                arrows[identity] = (expected_span, observed_span, evidence)
                arrow_error += abs(expected_span - observed_span)
                if abs(expected_span - observed_span) >= 2:
                    record("arrow_span_differs", "geometry", "edge", identity,
                           {**evidence, "head_span": expected_span}, {**detected, "head_span": observed_span})
        if edge.get("arrowhead") and actual.get("arrowhead") != edge["arrowhead"]:
            record("arrowhead_differs", "review", "edge", identity, evidence, detected)
        if _normalized_text(edge.get("label", "")) != _normalized_text(actual.get("label", "")):
            record("connection_caption_differs", "review", "edge", identity, evidence, detected)
    for edges in rendered_relationships.values():
        occurrences = Counter()
        for edge in edges:
            endpoints = tuple(
                ("matched", _key(reversed_pairs[identity])) if identity in reversed_pairs else
                ("unmatched", tuple(rendered[identity]["bounds"])) if identity in rendered else
                ("unmatched-rendered-id", identity)
                for identity in (edge["source"], edge["target"])
            )
            if edge["direction"] != "directed":
                endpoints = tuple(sorted(endpoints))
            topology = (edge["direction"], endpoints)
            occurrences[topology] += 1
            record("extra_rendered_connection", "structure",
                   rendered_evidence={"connection": edge, "stroke": actual_strokes.get(edge["id"])},
                   structural_key=(*topology, occurrences[topology]))
    for stroke in observations["strokes"]:
        if stroke.get("proposal_connection") is None:
            record("source_stroke_unresolved", "review", source_evidence={"stroke": stroke})
    for crossing in observations.get("topology_ambiguities", []):
        record("source_crossing_unresolved", "review", source_evidence=crossing, structural_key=crossing["id"])
    for code, outline, rendered_evidence in structure_issues:
        record(code, "structure", "node", outline["id"], outline, rendered_evidence)

    counts = Counter(item["severity"] for item in ledger)
    return _Assessment(
        ledger, issues, matches, typography, arrows, unmatched_connections, curved_routes, captions,
        text_witnesses, tuple(retained_text),
        {"structural_issues": counts["structure"], "matched_regions": len(matches),
         "geometry_error_px": geometry / max(1, len(matches)), "style_error": style / max(1, len(matches)),
         "label_error_px": label_error / max(1, len(matches)), "pixel_error": pixel_error,
         "arrow_error_px": arrow_error / max(1, len(arrows)),
         "caption_error_px": caption_error / max(1, len(captions))},
    )


def _adjust_color(native, source, rendered):
    return "#" + "".join(f"{min(255, max(0, int(native[i:i + 2], 16) + int(source[i:i + 2], 16) - int(rendered[i:i + 2], 16))):02x}"
                         for i in (1, 3, 5))


def _contains_geometry(outer, inner, *, top=0):
    return (inner["x"] >= 0 and inner["y"] >= top and
            inner["x"] + inner["width"] <= outer["width"] and inner["y"] + inner["height"] <= outer["height"])


def _group_contents(document, identity, target):
    group = next(item for item in document["nodes"] if _key(item["id"]) == _key(identity))
    if group["NodeParams"]["shape"] != "group" or any(
            _key(edge["source"]) == _key(identity) or _key(edge["target"]) == _key(identity)
            for edge in document["edges"]):
        return None
    old = group["NodeParams"]
    dx, dy = target["x"] - old["x"], target["y"] - old["y"]
    proposed = {}
    for item in document["nodes"]:
        params = item["NodeParams"]
        if _key(params["parent"]) != _key(identity):
            continue
        relative = {**params}
        if dx:
            relative["x"] = params["x"] - dx
        if dy:
            relative["y"] = params["y"] - dy
        minimum_y = min(params["y"], document["LayoutParams"]["header"])
        if not _contains_geometry(target, relative, top=minimum_y):
            return None
        proposed[item["id"]] = relative
    return proposed


def _candidates(document, assessment, factor, reinspections, hypotheses=(), headings=(), splits=(), retirements=()):
    model = {node["id"]: node for node in document["nodes"]}
    missing = {issue["target"]["id"] for issue in assessment.ledger if issue["code"] == "enclosure_missing"}
    actions = []
    if missing:
        for priority, outline_only in ((2200, False), (850, True)):
            actions.extend((priority, action) for action in enclosure_actions(
                document, hypotheses, missing, factor, outline_only=outline_only))
    codes = {(issue["code"], issue["target"]["id"]) for issue in assessment.ledger if issue["target"] is not None}
    for item in headings:
        if item["id"] not in model and ("heading_missing", item["id"]) in codes:
            actions.append((2100, heading_action(document, item, factor)))
    for item in splits:
        identity = item["target"]
        if ("incorrect_segmentation", identity) in codes:
            plan = split_plan(document, item, native_units_per_pixel=factor)
            if plan is not None:
                actions.append((2250, {"kind": "split_rectangle", "target": identity,
                                      "parameters": plan, "evidence": item}))
    for item in retirements:
        identity = item["target"]
        if ("unsupported_spanning_object", identity) in codes and identity in model:
            plan = retirement_plan(document, item, native_units_per_pixel=factor)
            if plan is not None:
                actions.append((2250, {"kind": "remove_redundant_frame", "target": identity,
                                      "parameters": plan, "evidence": item}))
    for identity, (expected, measured) in assessment.matches.items():
        node = model.get(identity)
        if node is None or ("incorrect_segmentation", identity) in codes:
            continue
        position, style = node["NodeParams"], node["NodeStyleParams"]
        group = position["shape"] == "group"
        evidence = _pixel_evidence(expected)
        correction = [a - b for a, b in zip(_corners(expected["bounds"]), _corners(measured["bounds"]))]
        outline_error = max(map(abs, correction))
        if outline_error >= 1:
            # Try the calibrated residual first, then half when the rendered
            # outline crosses a pixel boundary or dependent routing changes.
            for ratio in (1.0, 0.5):
                left, top, right, bottom = [max(-8, min(8, err)) * ratio * factor for err in correction]
                target = dict(zip(_GEOMETRY, (position["x"] + left, position["y"] + top,
                                              max(36, position["width"] + right - left),
                                              max(30, position["height"] + bottom - top))))
                parent = model.get(position["parent"])
                if parent:
                    container = parent["NodeParams"]
                    if _contains_geometry(container, position) and not _contains_geometry(container, target):
                        continue
                if any(position[key] != value for key, value in target.items()):
                    if group and _group_contents(document, identity, target) is None:
                        continue
                    kind = "align_group_frame" if group else "align_outline"
                    actions.append((outline_error * ratio, {"kind": kind, "target": identity,
                                    "parameters": target, "evidence": evidence}))
        if group:
            continue
        for field, parameter in (("fill_color", "fill"), ("stroke_color", "border_color")):
            one, two, native = expected.get(field), measured.get(field), style.get(parameter)
            if one and two and isinstance(native, str) and len(native) == 7 and native.startswith("#"):
                distance = _color_distance(one, two)
                if distance > 0.025:
                    value = _adjust_color(native, one, two)
                    if value != native:
                        actions.append((distance, {"kind": "calibrate_color", "target": identity,
                                        "parameters": {parameter: value}, "evidence": evidence}))
        if identity in assessment.label_metrics:
            (desired, lines), (actual, rendered_lines) = assessment.label_metrics[identity]
            excessive_wrap = rendered_lines > lines
            if abs(desired - actual) >= 1 or excessive_wrap:
                size = style["font_size"]
                ratio = max(0.85, min(0.91 if excessive_wrap else 1.15, desired / actual))
                limit = (ellipse_label_limit(node["label"], position["width"], position["height"])
                         if position["shape"] == "ellipse" else 100)
                value = round(max(6, min(limit, size * ratio)), 2)
                if value != size:
                    priority = abs(desired - actual) * 0.5 + (10 if excessive_wrap else 0)
                    actions.append((priority, {"kind": "calibrate_label", "target": identity,
                                              "parameters": {"font_size": value}, "evidence": evidence}))

    native_edges = {edge["id"] for edge in document["edges"]}
    for item in reinspections:
        expected = item["connection"]
        identity = expected["id"]
        if identity not in native_edges and identity in assessment.unmatched_connections:
            # Browser antialiasing can split a one-pixel stroke across two
            # rows. Test a half-pixel wider native stroke while retaining the
            # source width in the evidence. The rendered link must still be
            # recovered with the measured direction and attachments.
            width = expected["width"] + .5 * factor if item["origin"]["width"] == 1 else expected["width"]
            actions.append((2000, {"kind": "restore_connection", "target": identity,
                            "parameters": {**expected, "width": width}, "evidence": item}))
    for edge in document["edges"]:
        identity = edge["id"]
        evidence = assessment.unmatched_connections.get(identity)
        if evidence is not None and evidence["stroke"].get("width", 0) >= 1:
            # Probe visibility of a link already sourced from a measured stroke.
            # Acceptance still requires the corresponding relationship to become
            # observable. No endpoint, port, or graph claim is added or changed.
            width = edge["EdgeStyleParams"]["width"]
            for delta in (0.5, 1):
                value = min(15, width + delta * factor)
                if value != width:
                    actions.append((1000 - delta, {"kind": "clarify_connection", "target": identity,
                                    "parameters": {"width": value}, "evidence": evidence}))
        if identity in assessment.curved_routes:
            route = edge["EdgeParams"]
            if route["routing"] == "straight" and len(route["waypoints"]) >= 2:
                actions.append((50, {"kind": "smooth_connector", "target": identity,
                                    "parameters": {"routing": "curve"},
                                    "evidence": assessment.curved_routes[identity]}))
        if identity in assessment.caption_metrics:
            delta, evidence = assessment.caption_metrics[identity]
            if hypot(*delta) >= 2:
                position = edge["EdgeParams"]
                offsets = {field: position[field] + max(-8, min(8, error)) * factor
                           for field, error in zip(("label_offset_x", "label_offset_y"), delta)}
                actions.append((min(30, hypot(*delta)), {"kind": "align_caption", "target": identity,
                                "parameters": offsets, "evidence": evidence}))
        if identity in assessment.arrow_metrics:
            desired, actual, evidence = assessment.arrow_metrics[identity]
            if abs(desired - actual) >= 2:
                size = edge["EdgeParams"]["arrow_size"]
                ratio = max(.5, min(1.35, desired / actual))
                value = round(max(3, min(30, size * ratio)), 2)
                if value != size:
                    actions.append((abs(desired - actual), {"kind": "calibrate_arrow", "target": identity,
                                    "parameters": {"arrow_size": value}, "evidence": evidence}))
    actions.sort(key=lambda item: -item[0])
    return [action for _, action in actions]


def _restore_connection(document, connection, source_stroke):
    """Validate assembled native ports and edge before any caller sees the edit."""
    working = document
    identity = connection["id"]
    attachments = {}
    for role in ("source", "target"):
        node_id, anchor = connection[role], connection[role + "_anchor"]
        node = next((item for item in working["nodes"] if _key(item["id"]) == _key(node_id)), None)
        if node is None:
            raise ValueError("A measured endpoint does not identify a retained native object")
        ports = node["ports"]
        reusable = next((port for port in ports if port["side"] == anchor["side"] and
                         port["offset"] == anchor["offset"] and port["direction"] == "both" and
                         port["value_type"] == "" and port["max_connections"] is None), None)
        if reusable is not None:
            attachments[role + "_port"] = reusable["id"]
            continue
        identifier = identity + "-" + role
        occupied = {port["id"] for port in ports}
        if identifier in occupied:
            # Source-derived IDs normally cannot be occupied in the compiled
            # draft, but an existing user port remains authoritative.
            raise ValueError("A refinement port would conflict with an existing native port")
        attachments[role + "_port"] = identifier
        working = Update(working, target=node_id, ports=[*(Port(**item) for item in ports), Port(identifier, **anchor)])
    added = Edge(identity, connection["source"], connection["target"], connection.get("label", ""),
                 EdgeParams=EdgeParams(direction=connection["direction"], routing=connection["routing"],
                                       arrowhead=connection["arrowhead"], waypoints=connection.get("waypoints", ()),
                                       **attachments),
                 EdgeStyleParams=EdgeStyleParams(width=connection["width"], color=connection["color"],
                                                 dash=connection.get("dash", "solid")),
                 metadata={"reconstructionReinspection": {"stroke": source_stroke["id"], "scale": 2,
                                                           "methods": ["nearest", "lanczos"],
                                                           "source_width_px": source_stroke["width"]}})
    return Update(working, edges=[added])


_EDGE_PATCHES = {"restore_connection", "clarify_connection", "calibrate_arrow", "smooth_connector", "align_caption"}


def _trial_identity(action):
    parameters = action["parameters"]
    if action["kind"] in _STRUCTURAL_ACTIONS:
        # These guards are validated when applying a patch. A new unrelated
        # record can update the guard list without changing the proposed work.
        parameters = {key: value for key, value in parameters.items()
                      if key not in ("protected_nodes", "protected_edges")}
    return stable_digest([action["kind"], action["target"], parameters])


def _hybrid_advice_window(candidates, attempted, remaining_trials, remaining_seconds, trajectory):
    pending = {}
    for action in candidates:
        identity = _trial_identity(action)
        if identity not in attempted:
            pending.setdefault(identity, action)
    if any(action["kind"] == "restore_connection" for action in pending.values()):
        return [], 0, "source_evidence_precedence"
    if remaining_trials < 2:
        return [], 0, "fewer_than_two_trials"
    # The model sees only the repair kind and source region. Full and half
    # native adjustments of one footprint are indistinguishable in that menu.
    visible_choices = {}
    for action in pending.values():
        region = action_region(action)
        if region is not None and max(region[2:]) >= 2:
            choice = action["kind"], tuple(round(value, 2) for value in region)
            visible_choices.setdefault(choice, action)
    if len(visible_choices) < 2:
        return [], 0, "fewer_than_two_choices"
    # Leave time for at least two native render and validation passes. A costly
    # observed pass is more informative than a fixed warm-render expectation.
    slowest_trial = max((trial["elapsed_seconds"] for trial in trajectory), default=0)
    timeout = min(12, remaining_seconds - max(5, 2 * slowest_trial))
    if timeout < 3:
        return [], 0, "budget_unavailable"
    return list(visible_choices.values()), timeout, None


def _target_kind(action):
    return "edge" if action["kind"] in _EDGE_PATCHES else "node"


def _apply(document, action):
    if action["kind"] in _STRUCTURAL_ACTIONS:
        return apply_structure(document, action["parameters"])
    if action["kind"] == "restore_connection":
        return _restore_connection(document, action["parameters"], action["evidence"]["origin"])
    identity = action["target"]
    kind = _target_kind(action)
    item = next(item for item in document[kind + "s"] if _key(item["id"]) == _key(identity))
    if action["kind"] == "align_group_frame":
        geometry = action["parameters"]
        contents = _group_contents(document, identity, geometry)
        if contents is None:
            raise ValueError("Group frame correction would displace a child or an attached connector")
        changes = {identity: {**item["NodeParams"], **geometry}, **contents}
        return Open({**document, "nodes": [
            {**node, "NodeParams": changes[node["id"]]} if node["id"] in changes else node
            for node in document["nodes"]
        ]})
    constructors = {"align_outline": NodeParams, "clarify_connection": EdgeStyleParams,
                    "calibrate_arrow": EdgeParams, "smooth_connector": EdgeParams, "align_caption": EdgeParams,
                    "calibrate_color": NodeStyleParams, "calibrate_label": NodeStyleParams}
    constructor = constructors[action["kind"]]
    parameter = constructor.__name__
    value = constructor(**{**item[parameter], **action["parameters"]})
    return Update(document, target=identity, kind=kind, **{parameter: value})


def _affected_objects(document, action):
    targets = [{"kind": _target_kind(action), "id": action["target"]}]
    if action["kind"] == "recover_enclosure":
        targets += [{"kind": "node", "id": identity} for identity in action["evidence"]["enclosures"]
                    if identity != action["target"]]
        targets += [{"kind": "node", "id": identity} for identity, _ in action["parameters"]["reparent"]]
    elif action["kind"] == "split_rectangle":
        targets += [{"kind": "node", "id": part["id"]} for part in action["evidence"]["parts"]
                    if part["id"] != action["target"]]
    elif action["kind"] == "align_group_frame":
        group_id = _key(action["target"])
        targets += [{"kind": "node", "id": node["id"]} for node in document["nodes"]
                    if _key(node["NodeParams"]["parent"]) == group_id]
    elif action["kind"] == "restore_connection":
        targets += [{"kind": "node", "id": action["parameters"][role]} for role in ("source", "target")]
    return targets


def _decision(previous, candidate, action, region_before, region_after, *, outside_unchanged=False):
    if candidate.issues - previous.issues:
        return "structural_regression"
    if (previous.label_metrics.keys() - candidate.label_metrics.keys() or
            previous.arrow_metrics.keys() - candidate.arrow_metrics.keys() or
            previous.caption_metrics.keys() - candidate.caption_metrics.keys()):
        return "lost_comparable_evidence"
    if action["kind"] in _STRUCTURAL_ACTIONS:
        code, identities = {
            "recover_enclosure": ("enclosure_missing", action["evidence"].get("enclosures")),
            "recover_heading": ("heading_missing", [action["target"]]),
            "split_rectangle": ("incorrect_segmentation", [action["target"]]),
            "remove_redundant_frame": ("unsupported_spanning_object", [action["target"]]),
        }[action["kind"]]
        expected = {(code, "node", _key(identity)) for identity in identities}
        if not expected <= previous.issues - candidate.issues:
            return "structure_still_unverified"
        if action["kind"] == "remove_redundant_frame":
            if outside_unchanged and candidate.score["pixel_error"] <= previous.score["pixel_error"] + .004:
                return "structural_improvement"
            return "removal_changed_surroundings"
        heading = action["kind"] == "recover_heading"
        if (heading and candidate.score["pixel_error"] > previous.score["pixel_error"] + .001
                or not structure_region_improved(region_before, region_after, recognized_heading=heading)):
            return "structure_region_not_improved"
        return "structural_improvement"
    if action["kind"] in ("restore_connection", "clarify_connection"):
        outstanding = ("connection_unmatched", "edge", _key(action["target"]))
        if outstanding in candidate.issues or outstanding not in previous.issues:
            return "link_still_unobserved"
        if (action["kind"] == "restore_connection" and
                candidate.score["pixel_error"] > previous.score["pixel_error"] + .001):
            return "pixel_regression"
    if previous.issues - candidate.issues and action["kind"] not in ("smooth_connector", "align_caption"):
        return "structural_improvement"
    old, new = previous.score, candidate.score
    # Keep conservative, independent outline/material evidence as well as a
    # pixel veto. Smaller pixels alone cannot turn a trial into a successful edit.
    if new["pixel_error"] > old["pixel_error"] + 0.001:
        return "pixel_regression"
    if region_before is not None and region_after is not None:
        a, b = region_before["edge_disagreement"], region_after["edge_disagreement"]
        if b is not None and a is not None and b > a + 0.015:
            return "local_contour_regression"
    if action["kind"] == "smooth_connector":
        if action["target"] not in candidate.curved_routes:
            return "lost_comparable_route"
        if region_before is None or region_after is None:
            return "route_evidence_unavailable"
        if (region_after["pixel_error"] < region_before["pixel_error"] - 0.0001 and
                region_after["rendered_edge_pixels"] >= 8):
            return "route_improvement"
        return "route_not_improved"
    if action["kind"] == "align_caption":
        identity = action["target"]
        if hypot(*candidate.caption_metrics[identity][0]) < hypot(*previous.caption_metrics[identity][0]) - 0.5:
            return "caption_improvement"
        return "caption_not_improved"
    geometry_gain = old["geometry_error_px"] - new["geometry_error_px"]
    if geometry_gain > 0.0001:
        return "outline_improvement"
    if abs(geometry_gain) <= 0.0001:
        label_gain = old["label_error_px"] - new["label_error_px"]
        if label_gain > 0.0001:
            return "typography_improvement"
        if abs(label_gain) <= 0.0001:
            arrow_gain = old["arrow_error_px"] - new["arrow_error_px"]
            if arrow_gain > 0.0001:
                return "marker_improvement"
            if abs(arrow_gain) <= 0.0001 and old["style_error"] - new["style_error"] > 0.0001:
                return "material_improvement"
    return "no_evidence_improvement"


def _working_rgb(image_bytes, rectification, normalize_lighting):
    np, Image = _raster_dependencies()
    image, _, _, _ = _prepare_reference(BytesIO(image_bytes), np, Image, rectification, normalize_lighting)
    return np.asarray(image)


def _with_confirmed_connections(observations, proposal, confirmations):
    if not confirmations:
        return observations, proposal
    ids = {item["origin"]["id"]: item["connection"]["id"] for item in confirmations}
    resolved_strokes = [{**stroke, "proposal_connection": ids[stroke["id"]]} if stroke["id"] in ids else stroke
                        for stroke in observations["strokes"]]
    return {**observations, "strokes": resolved_strokes}, {
        **proposal, "connections": [*proposal["connections"], *(item["connection"] for item in confirmations)],
    }


def _capture_rgb(png, frame):
    np, Image = _raster_dependencies()
    if not isinstance(png, bytes) or len(png) > 8 * 1024 * 1024:
        raise ValueError("The candidate renderer must return bounded PNG bytes")
    rendered, image_format, _ = _decode_raster(BytesIO(png), Image)
    if image_format != "PNG" or rendered.size != (frame["width"], frame["height"]):
        raise ValueError("The candidate must use the same pixel frame as the reference")
    return np.asarray(rendered)


def _assess_png(png, rendered_rgb, reference_rgb, observations, proposal, *,
                recheck_rendered=False, should_stop=lambda: False, previous=None, previous_rgb=None,
                hypotheses=(), headings=(), splits=(), retirements=(), document=None, factor=1):
    np, _ = _raster_dependencies()
    rendered_evidence, rendered_proposal = observe_image(png)
    if recheck_rendered:
        # Browser antialiasing can distribute a one-pixel native stroke across
        # two rows. Apply the same agreement check to its measured footprint.
        confirmed = reinspect_faint_connections(rendered_rgb, rendered_evidence, rendered_proposal, should_stop,
                                                max_width=2)
        rendered_evidence, rendered_proposal = _with_confirmed_connections(rendered_evidence, rendered_proposal,
                                                                           confirmed)
    error = float(np.abs(np.subtract(reference_rgb, rendered_rgb, dtype=np.int16)).mean() / 255)
    structure_issues = []
    if hypotheses:
        structure_issues.extend(enclosure_discrepancies(document, hypotheses, rendered_rgb, np, factor))
        rendered_evidence = omit_added_enclosures(hypotheses, document, rendered_evidence)
    if splits:
        structure_issues.extend(split_discrepancies(document, splits, rendered_evidence, split_render_evidence, factor))
        observations, proposal = with_split_expectations(observations, proposal, splits, factor)
    if retirements:
        native_ids = {item["id"] for item in document["nodes"]}
        for item in retirements:
            if item["target"] in native_ids or retirement_render_evidence(item, rendered_evidence) is None:
                structure_issues.append(("unsupported_spanning_object", {**item, "id": item["target"]}, None))
        observations, proposal = without_redundant_expectations(observations, proposal, retirements)
    if headings:
        nodes = {item["id"]: item for item in document["nodes"]}
        for item in headings:
            heading = nodes.get(item["id"])
            if heading is None:
                structure_issues.append(("heading_missing", item, None))
            elif heading["label"] != item["label"] or match_heading(item, rendered_evidence["text"]) is None:
                structure_issues.append(("heading_render_unverified", item, None))
    return _assess(observations, proposal, rendered_evidence, rendered_proposal, error, reference_rgb, rendered_rgb,
                   previous=previous, previous_rgb=previous_rgb, structure_issues=structure_issues)


def optimize_reconstruction(image_bytes, render_candidate, *, max_trials=6, max_seconds=20, node="node",
                            on_progress=None, on_accept=None, interrupted=None,
                            normalize_lighting=False, rectification=None,
                            ai_model=None, ai_critique=False, ai_infer=None, on_review_image=None,
                            ai_strategy="rank"):
    """Compile a local source once and measure bounded edits to one native diagram.

    The renderer receives the document and a frame with width, height, and
    native_units_per_pixel. Its PNG must cover that exact source or rectified
    pixel space. Unsuccessful trials cannot change the returned native document.
    Progress contains native diagrams only for the initial and accepted steps.
    The timing budget is checked between perception/render calls. The hybrid
    advisory strategy yields to source-confirmed links and preserves native
    trial time before considering one optional advisory episode.
    """
    if type(max_trials) is not int or not 0 <= max_trials <= 24:
        raise ValueError("Use between zero and 24 reconstruction trials")
    if type(max_seconds) not in (int, float) or not isfinite(max_seconds) or not 0 <= max_seconds <= 60:
        raise ValueError("Use a reconstruction budget of zero to 60 seconds")
    if type(ai_critique) is not bool or (ai_model is None and ai_critique):
        raise ValueError("Choose a local model to enable visual critique")
    if not isinstance(ai_strategy, str) or ai_strategy not in ("rank", "hybrid"):
        raise ValueError("Choose the rank or hybrid advisory strategy")
    started = monotonic()
    elapsed = lambda: monotonic() - started

    def notify(phase, message, **details):
        if on_progress is not None:
            on_progress({"phase": phase, "message": message, **details})

    def canceled():
        return interrupted is not None and interrupted()

    notify("observing", "Reading the reference image.")
    observations, proposal = observe_image(image_bytes, rectification=rectification, normalize_lighting=normalize_lighting)
    source_scene = build_source_scene(observations, proposal)
    timings = {"observe_source": elapsed()}
    initial = reconstruct(proposal, node=node)
    provenance = initial["metadata"]["reconstruction"]
    provenance.update({field: observations[field] for field in ("reference", "analysis", "rectification")
                       if field in observations})
    initial = Open(initial)
    timings["compile"] = elapsed() - timings["observe_source"]
    notify("initial", "Found editable objects. Checking the rendered draft.", diagram=deepcopy(initial))
    dimensions = observations.get("rectification", observations["reference"])
    frame = {axis: dimensions[axis] for axis in ("width", "height")}
    factor = observations.get("analysis", {}).get("native_units_per_pixel", 1)
    frame["native_units_per_pixel"] = factor

    best = initial
    best_rgb = None
    initial_png = best_png = None
    initial_assessment = assessment = None
    compared_observations, compared_proposal = observations, proposal
    reinspection = []
    structure_hypotheses = []
    headings = []
    splits = []
    retirements = []
    trajectory = []
    limitation = None
    stop = "trial_budget"
    attempted = set()
    evaluated_images = set()
    history = IssueHistory()
    advice = None if ai_model is None else {
        "model": ai_model, "critique": ai_critique, "strategy": ai_strategy,
        "status": "not_needed", "fallback": False, "phases": [],
        "calls": 0, "episodes": 0, "routing": [],
    }

    def should_stop():
        return canceled() or elapsed() >= max_seconds

    if canceled():
        stop = "canceled"
    elif (frame["width"] * frame["height"] > _FEEDBACK_MAX_PIXELS or
          len(proposal["nodes"]) + len(proposal["connections"]) > _FEEDBACK_MAX_OBJECTS):
        stop = "feedback_coverage_limit"
        limitation = "The detected scene exceeds the iterative feedback budget."
    else:
        notify("rendering", "Rendering the initial editable draft.")
        try:
            phase_started = monotonic()
            reference_rgb = _working_rgb(image_bytes, rectification, normalize_lighting)
            first_png = render_candidate(initial, frame)
            best_rgb = _capture_rgb(first_png, frame)
            initial_png = best_png = first_png
            evaluated_images.add(sha256(initial_png).hexdigest())
            timings["initial_render"] = monotonic() - phase_started
            phase_started = monotonic()
            if max_trials and not should_stop():
                structure_hypotheses = observe_structure(reference_rgb, observations, proposal, should_stop)
                if structure_hypotheses:
                    source_scene = {**source_scene, "structure_hypotheses": structure_hypotheses}
                headings = observe_headings(reference_rgb, observations, structure_hypotheses, should_stop)
                if headings:
                    source_scene = {**source_scene, "heading_hypotheses": headings}
                splits = identify_splits(reference_rgb, observations, proposal, should_stop)
                if splits:
                    source_scene = {**source_scene, "segmentation_hypotheses": splits}
                retirements = identify_redundant_frames(reference_rgb, observations, proposal, should_stop)
                if retirements:
                    source_scene = {**source_scene, "retirement_hypotheses": retirements}
            timings["structural_perception"] = monotonic() - phase_started
            phase_started = monotonic()
            reinspection = reinspect_faint_connections(reference_rgb, observations, proposal, should_stop)
            source_scene = enrich_source_scene(source_scene, reinspection)
            compared_observations, compared_proposal = _with_confirmed_connections(observations, proposal, reinspection)
            initial_assessment = assessment = _assess_png(
                initial_png, best_rgb, reference_rgb, compared_observations, compared_proposal,
                recheck_rendered=bool(reinspection), should_stop=should_stop, hypotheses=structure_hypotheses,
                headings=headings, splits=splits, retirements=retirements, document=initial, factor=factor,
            )
            history.observe(assessment.ledger, 0)
            timings["initial_comparison"] = monotonic() - phase_started
        except (ValueError, RuntimeError, OSError, ImportError) as error:
            stop = "canceled" if canceled() else "feedback_unavailable"
            if stop != "canceled":
                limitation = str(error)[:500]

    if assessment is not None:
        np, _ = _raster_dependencies()
        for iteration in range(1, max_trials + 1):
            if should_stop():
                stop = "canceled" if canceled() else "time_budget"
                break
            candidates = _candidates(best, assessment, factor, reinspection, structure_hypotheses,
                                     headings, splits, retirements)
            reordered_first = None
            eligible = []
            if advice is not None and not advice["episodes"]:
                if ai_strategy == "hybrid":
                    eligible, timeout, reason = _hybrid_advice_window(
                        candidates, attempted, max_trials - iteration + 1,
                        max_seconds - elapsed(), trajectory,
                    )
                    decision = "advise" if reason is None else (
                        "defer" if reason == "source_evidence_precedence" else "skip"
                    )
                    advice["routing"].append({"iteration": iteration, "decision": decision, "reason": reason})
                    if reason is not None:
                        advice["status"] = reason
                elif iteration == 1 and candidates:
                    timeout = min(45, max(0, max_seconds - elapsed() - 5))
                    if timeout >= 1:
                        eligible = candidates
                        advice["routing"].append({"iteration": iteration, "decision": "advise", "reason": None})
                    else:
                        advice["routing"].append(
                            {"iteration": iteration, "decision": "skip", "reason": "budget_unavailable"}
                        )
                        advice.update(status="budget_unavailable", fallback=True)

            if eligible:
                from .ai_reconstruction import rank_actions
                from .host_inference import request_aw

                advice["episodes"] += 1
                notify("advising", "Asking the selected local model to review supported corrections.")
                phase_started = monotonic()
                source_image = image_bytes
                if rectification is not None or normalize_lighting:
                    _, image_type = _raster_dependencies()
                    prepared = BytesIO()
                    image_type.fromarray(reference_rgb).save(prepared, format="PNG")
                    source_image = prepared.getvalue()
                infer = ai_infer if ai_infer is not None else request_aw

                def counted_infer(*args, **kwargs):
                    advice["calls"] += 1
                    return infer(*args, **kwargs)

                ranked, phases = rank_actions(
                    eligible, model=ai_model, source=source_image,
                    rendered=best_png if ai_critique else None,
                    infer=counted_infer, timeout=timeout, interrupted=canceled,
                    on_review_image=on_review_image, require_visible_alternatives=ai_strategy == "hybrid",
                )
                timings["local_ai"] = monotonic() - phase_started
                statuses = {phase["status"] for phase in phases}
                fallback = "fallback" in statuses
                if "ranked" in statuses:
                    if ranked[0] is not eligible[0]:
                        reordered_first = ranked[0]
                    if ai_strategy == "hybrid":
                        # Replace only the offered entries. Other native repair
                        # options keep their original place in the trial order.
                        offered = {id(action) for action in eligible}
                        preferred = iter(ranked)
                        candidates = [next(preferred) if id(action) in offered else action for action in candidates]
                    else:
                        candidates = ranked
                    status = "ranked"
                elif "canceled" in statuses:
                    status = "canceled"
                elif fallback:
                    status = "fallback"
                else:
                    status = "abstained" if "abstained" in statuses else "not_needed"
                advice.update(status=status, fallback=fallback, phases=phases)
            if should_stop():
                stop = "canceled" if canceled() else "time_budget"
                break
            action = None
            for candidate in candidates:
                identity = _trial_identity(candidate)
                if identity not in attempted:
                    attempted.add(identity)
                    action = candidate
                    break
            if action is None:
                stop = "converged" if not trajectory or trajectory[-1]["accepted"] else "no_improving_candidate"
                break
            trial_started = monotonic()
            prior_score = assessment.score
            trial_score = None
            output_digest = None
            accepted = False
            outside_unchanged = None
            region_before = region_after = None
            current_issues = {item["id"] for item in assessment.ledger}
            affected = _affected_objects(best, action)
            affected_keys = {(item["kind"], _key(item["id"])) for item in affected}
            related = [item["id"] for item in assessment.ledger if item["target"] is not None and
                       (item["target"]["kind"], _key(item["target"]["id"])) in affected_keys]
            added_issues = resolved_issues = []
            retained_pixel_labels = ()
            notify("rendering", "Checking a local correction.", iteration=iteration, action=action)
            try:
                proposed = _apply(best, action)
                png = render_candidate(proposed, frame)
                rendered_rgb = _capture_rgb(png, frame)
                output_digest = sha256(png).hexdigest()
                if canceled():
                    reason = "canceled"
                elif should_stop():
                    reason = "time_budget"
                elif output_digest in evaluated_images:
                    reason = "repeated_render"
                else:
                    trial = _assess_png(png, rendered_rgb, reference_rgb, compared_observations, compared_proposal,
                                        recheck_rendered=bool(reinspection), should_stop=should_stop,
                                        previous=assessment, previous_rgb=best_rgb, hypotheses=structure_hypotheses,
                                        headings=headings, splits=splits, retirements=retirements,
                                        document=proposed, factor=factor)
                    retained_pixel_labels = trial.retained_text
                    evaluated_images.add(output_digest)
                    trial_score = trial.score
                    bounds = action_region(action)
                    region_before = compare_region(reference_rgb, best_rgb, bounds, np)
                    region_after = compare_region(reference_rgb, rendered_rgb, bounds, np)
                    if action["kind"] == "remove_redundant_frame" and region_before is not None:
                        x, y, width, height = region_before["bounds"]
                        outside_unchanged = all(np.array_equal(best_rgb[row, col], rendered_rgb[row, col])
                                                for row, col in (
                                                    (slice(None, y), slice(None)),
                                                    (slice(y + height, None), slice(None)),
                                                    (slice(y, y + height), slice(None, x)),
                                                    (slice(y, y + height), slice(x + width, None)),
                                                ))
                    reason = ("canceled" if canceled() else
                              _decision(assessment, trial, action, region_before, region_after,
                                        outside_unchanged=outside_unchanged))
                    accepted = reason in ("structural_improvement", "outline_improvement", "typography_improvement",
                                          "marker_improvement", "material_improvement", "route_improvement",
                                          "caption_improvement")
                    trial_issues = {item["id"] for item in trial.ledger}
                    added_issues = sorted(trial_issues - current_issues)
                    resolved_issues = sorted(current_issues - trial_issues)
                    if accepted:
                        best, best_png, best_rgb, assessment = proposed, png, rendered_rgb, trial
                        history.observe(assessment.ledger, iteration)
                        history.changes(added_issues, resolved_issues, iteration)
            except (ValueError, RuntimeError, OSError, ImportError) as error:
                reason = "canceled" if canceled() else "trial_unavailable"
                limitation = str(error)[:500] if reason != "canceled" else None
            # Preserve separate reward terms rather than teaching a policy to
            # trade a source-backed relationship for convenient pixel agreement.
            reward = None if trial_score is None else {
                metric: prior_score[metric] - trial_score[metric]
                for metric in prior_score if metric != "matched_regions"
            }
            record = {"iteration": iteration, "action": action, "accepted": accepted, "reason": reason,
                      "prior_score": prior_score, "score": trial_score, "reward": reward,
                      "affected_objects": affected,
                      "retained_pixel_labels": retained_pixel_labels,
                      "outside_unchanged": outside_unchanged,
                      "region_before": region_before, "region_after": region_after, "addressed_issues": related,
                      "candidate_opened_issues": added_issues, "candidate_resolved_issues": resolved_issues,
                      "rendered_sha256": output_digest, "elapsed_seconds": monotonic() - trial_started}
            if action is reordered_first:
                record["model_reordered"] = True
            trajectory.append(record)
            history.attempted(related, iteration, action["kind"], reason, accepted)
            if accepted:
                if on_accept is not None:
                    on_accept(iteration, best, best_png)
                notify("accepted", "An evidence-supported correction improved the draft.",
                       diagram=deepcopy(best), iteration=iteration, score=assessment.score)
            else:
                notify("evaluated", "Kept the existing draft.", iteration=iteration, reason=reason)
            if reason in ("canceled", "time_budget"):
                stop = reason
                break

    if canceled():
        stop = "canceled"
    ledger = list(assessment.ledger) if assessment is not None else []
    for evidence in observations.get("outline_ambiguities", []):
        # A source-only finding uses the existing missing-shape review. It is
        # outside the render score and cannot propose an automatic native edit.
        code = "region_unmatched"
        ledger.append({"id": issue_id(code, None, None, None, evidence["id"]), "code": code, "severity": "review",
                       "confidence": "unconfirmed", "target": None, "source_evidence": deepcopy(evidence),
                       "rendered_evidence": None})
    if limitation:
        code = stop if assessment is None else "trial_unavailable"
        detail = {"detail": limitation}
        ledger.append({"id": issue_id(code, None, None, detail), "code": code, "severity": "review",
                       "confidence": "unconfirmed", "target": None, "source_evidence": None,
                       "rendered_evidence": detail})
    if limitation or observations.get("outline_ambiguities"):
        history.observe(ledger, len(trajectory))
    # Keep source evidence, original compiler proposal, initial and best render
    # separately. None means no production render was available for that state.
    notify("finished", "The best editable draft is ready.", stop_reason=stop)
    return {
        "initial": initial, "diagram": best, "initial_png": initial_png, "png": best_png,
        "observations": observations, "proposal": proposal, "reinspection": reinspection, "source_scene": source_scene,
        "ledger": ledger, "trajectory": trajectory,
        "issue_history": history.report(), "phase_seconds": timings,
        "initial_score": initial_assessment.score if initial_assessment is not None else None,
        "score": assessment.score if assessment is not None else None, "stop_reason": stop,
        "elapsed_seconds": elapsed(), "frame": frame, "ai": advice,
    }
