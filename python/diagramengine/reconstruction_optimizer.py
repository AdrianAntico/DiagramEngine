"""Bounded, evidence-driven refinements of one editable native reconstruction."""

from collections import Counter, defaultdict
from copy import deepcopy
from dataclasses import dataclass
from hashlib import sha256
from io import BytesIO
from math import ceil, isfinite
from statistics import median
from time import monotonic

from . import Edge, EdgeParams, EdgeStyleParams, NodeParams, NodeStyleParams, Open, Port, Update, _key
from .raster_reconstruction import (
    _decode_raster, _paper_illumination, _raster_dependencies, _rectify, observe_image,
)
from .reconstruction import reconstruct
from .reconstruction_reinspection import _region_pairs, reinspect_faint_connections


# Perception includes OCR and several contour searches. Keep repeated full-frame
# work bounded separately from the limits for a one-pass reconstruction.
_FEEDBACK_MAX_PIXELS = 2_000_000
_FEEDBACK_MAX_OBJECTS = 300
_GEOMETRY = ("x", "y", "width", "height")


@dataclass
class _Assessment:
    ledger: list
    issues: set
    matches: dict
    label_metrics: dict
    arrow_metrics: dict
    unmatched_connections: dict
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
    return tuple((median(row["bounds"][3] for row in words), len({row["line"] for row in words}))
                 for words in (one, two))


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


def _assess(observations, proposal, rendered_observations, rendered_proposal, pixel_error, reference_rgb, rendered_rgb):
    source = {item["id"]: item for item in observations["regions"]}
    rendered = {item["id"]: item for item in rendered_observations["regions"]}
    expected_nodes = {item["id"]: item for item in proposal["nodes"]}
    actual_nodes = {item["id"]: item for item in rendered_proposal["nodes"]}
    pairs = _region_pairs(source.values(), rendered.values())
    reversed_pairs = {render_id: source_id for source_id, render_id in pairs.items()}
    ledger, issues, matches = [], set(), {}
    source_text, rendered_text = _text_by_region(observations), _text_by_region(rendered_observations)
    typography, arrows, unmatched_connections = {}, {}, {}
    geometry = style = label_error = arrow_error = 0.0

    def record(code, severity, kind=None, identity=None, source_evidence=None, rendered_evidence=None, *,
               structural_key=None):
        target = None if identity is None else {"kind": kind, "id": identity}
        ledger.append({"code": code, "severity": severity, "target": target,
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
        if label != actual_label:
            # OCR is evidence about rendered text legibility, not authority to
            # overwrite a once-compiled label with a competing transcription.
            record("rendered_text_differs" if label else "source_text_unresolved",
                   "structure" if label else "review", "node", identity,
                   {**evidence, "label": label}, {**measured, "label": actual_label})
        elif label and not expected_node.get("content") and expected_node["shape"] != "group":
            footprints = _text_footprint(source_text[identity], rendered_text[actual_id], label)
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
    for edge in proposal["connections"]:
        identity = edge["id"]
        relationship = _relationship(edge)
        peers = rendered_relationships[relationship]
        evidence = {"connection": edge, "stroke": strokes.get(identity)}
        if not peers:
            _, (a, b) = relationship
            counterparts = [key for key, values in rendered_relationships.items() if key is not None and values
                            and frozenset(key[1]) == frozenset((a, b))]
            if len(counterparts) == 1 and len(rendered_relationships[counterparts[0]]) == 1:
                counterpart = rendered_relationships[counterparts[0]].pop()
                record("connection_direction_differs", "structure", "edge", identity, evidence,
                       {"connection": counterpart, "stroke": actual_strokes.get(counterpart["id"])})
            else:
                record("connection_unmatched", "structure", "edge", identity, evidence)
                if edge["source"] in pairs and edge["target"] in pairs and strokes.get(identity):
                    unmatched_connections[identity] = evidence
            continue
        unique = len(peers) == expected_relationships[relationship] == 1
        actual = peers.pop(0)
        detected = {"connection": actual, "stroke": actual_strokes.get(actual["id"])}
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
        for edge in edges:
            record("extra_rendered_connection", "structure",
                   rendered_evidence={"connection": edge, "stroke": actual_strokes.get(edge["id"])},
                   structural_key=edge["id"])
    for stroke in observations["strokes"]:
        if stroke.get("proposal_connection") is None:
            record("source_stroke_unresolved", "review", source_evidence={"stroke": stroke})

    counts = Counter(item["severity"] for item in ledger)
    return _Assessment(
        ledger, issues, matches, typography, arrows, unmatched_connections,
        {"structural_issues": counts["structure"], "matched_regions": len(matches),
         "geometry_error_px": geometry / max(1, len(matches)), "style_error": style / max(1, len(matches)),
         "label_error_px": label_error / max(1, len(matches)), "pixel_error": pixel_error,
         "arrow_error_px": arrow_error / max(1, len(arrows))},
    )


def _adjust_color(native, source, rendered):
    return "#" + "".join(f"{min(255, max(0, int(native[i:i + 2], 16) + int(source[i:i + 2], 16) - int(rendered[i:i + 2], 16))):02x}"
                         for i in (1, 3, 5))


def _candidates(document, assessment, factor, reinspections):
    model = {node["id"]: node for node in document["nodes"]}
    actions = []
    for identity, (expected, measured) in assessment.matches.items():
        node = model[identity]
        position, style = node["NodeParams"], node["NodeStyleParams"]
        if position["shape"] == "group":
            # Moving a container would also move all its descendants; it is
            # outside the scope of an independent contour correction.
            continue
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
                    was_inside = (position["x"] >= 0 and position["y"] >= 0 and
                                  position["x"] + position["width"] <= container["width"] and
                                  position["y"] + position["height"] <= container["height"])
                    if was_inside and (target["x"] < 0 or target["y"] < 0 or
                                       target["x"] + target["width"] > container["width"] or
                                       target["y"] + target["height"] > container["height"]):
                        continue
                if any(position[key] != value for key, value in target.items()):
                    actions.append((outline_error * ratio, {"kind": "align_outline", "target": identity,
                                    "parameters": target, "evidence": evidence}))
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
                value = round(max(6, min(100, size * ratio)), 2)
                if value != size:
                    priority = abs(desired - actual) * 0.5 + (10 if excessive_wrap else 0)
                    actions.append((priority, {"kind": "calibrate_label", "target": identity,
                                              "parameters": {"font_size": value}, "evidence": evidence}))

    native_edges = {edge["id"] for edge in document["edges"]}
    for item in reinspections:
        expected = item["connection"]
        identity = expected["id"]
        if identity not in native_edges and identity in assessment.unmatched_connections:
            actions.append((2000, {"kind": "restore_connection", "target": identity,
                            "parameters": expected, "evidence": item}))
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
        node = next(item for item in working["nodes"] if _key(item["id"]) == _key(node_id))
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
    added = Edge(identity, connection["source"], connection["target"],
                 EdgeParams=EdgeParams(direction="directed", routing="straight", arrowhead="triangle", **attachments),
                 EdgeStyleParams=EdgeStyleParams(width=connection["width"], color=connection["color"]),
                 metadata={"reconstructionReinspection": {"stroke": source_stroke["id"], "scale": 2,
                                                           "methods": ["nearest", "lanczos"]}})
    return Update(working, edges=[added])


def _apply(document, action):
    if action["kind"] == "restore_connection":
        return _restore_connection(document, action["parameters"], action["evidence"]["origin"])
    identity = action["target"]
    kind = "edge" if action["kind"] in ("clarify_connection", "calibrate_arrow") else "node"
    item = next(item for item in document[kind + "s"] if _key(item["id"]) == _key(identity))
    constructors = {"align_outline": NodeParams, "clarify_connection": EdgeStyleParams, "calibrate_arrow": EdgeParams}
    constructor = constructors.get(action["kind"], NodeStyleParams)
    parameter = constructor.__name__
    value = constructor(**{**item[parameter], **action["parameters"]})
    return Update(document, target=identity, kind=kind, **{parameter: value})


def _decision(previous, candidate, action):
    if candidate.issues - previous.issues:
        return "structural_regression"
    if action["kind"] == "restore_connection":
        outstanding = ("connection_unmatched", "edge", _key(action["target"]))
        if outstanding in candidate.issues or outstanding not in previous.issues:
            return "restored_link_still_unobserved"
    if previous.issues - candidate.issues:
        return "structural_improvement"
    if action["kind"] == "clarify_connection":
        return "link_still_unobserved"
    if (previous.label_metrics.keys() - candidate.label_metrics.keys() or
            previous.arrow_metrics.keys() - candidate.arrow_metrics.keys()):
        return "lost_comparable_evidence"
    old, new = previous.score, candidate.score
    # Keep conservative, independent outline/material evidence as well as a
    # pixel veto. Smaller pixels alone cannot turn a trial into a successful edit.
    if new["pixel_error"] > old["pixel_error"] + 0.001:
        return "pixel_regression"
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
    image, _ = _decode_raster(BytesIO(image_bytes), Image)
    if rectification is not None:
        image = _rectify(image, rectification, np, Image)
    if normalize_lighting:
        image, _ = _paper_illumination(image, np, Image)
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


def _assess_png(png, frame, reference_rgb, observations, proposal, *,
                recheck_rendered=False, should_stop=lambda: False):
    np, Image = _raster_dependencies()
    if not isinstance(png, bytes) or len(png) > 8 * 1024 * 1024:
        raise ValueError("The candidate renderer must return bounded PNG bytes")
    rendered, image_format = _decode_raster(BytesIO(png), Image)
    if image_format != "PNG" or rendered.size != (frame["width"], frame["height"]):
        raise ValueError("The candidate must use the same pixel frame as the reference")
    rendered_evidence, rendered_proposal = observe_image(png)
    rendered_rgb = np.asarray(rendered)
    if recheck_rendered:
        # Browser antialiasing can distribute a one-pixel native stroke across
        # two rows. Apply the same agreement check to its measured footprint.
        confirmed = reinspect_faint_connections(rendered_rgb, rendered_evidence, rendered_proposal, should_stop,
                                                max_width=2)
        rendered_evidence, rendered_proposal = _with_confirmed_connections(rendered_evidence, rendered_proposal,
                                                                           confirmed)
    error = float(np.abs(np.subtract(reference_rgb, rendered_rgb, dtype=np.int16)).mean() / 255)
    return _assess(observations, proposal, rendered_evidence, rendered_proposal, error, reference_rgb, rendered_rgb)


def optimize_reconstruction(image_bytes, render_candidate, *, max_trials=6, max_seconds=20, node="node",
                            on_progress=None, interrupted=None, normalize_lighting=False, rectification=None):
    """Compile a local source once and measure bounded edits to one native diagram.

    The renderer receives the document and a frame with width, height, and
    native_units_per_pixel. Its PNG must cover that exact source or rectified
    pixel space. Unsuccessful trials cannot change the returned native document.
    Progress contains native diagrams only for the initial and accepted steps.
    The timing budget is checked between perception/render calls.
    """
    if type(max_trials) is not int or not 0 <= max_trials <= 24:
        raise ValueError("Use between zero and 24 reconstruction trials")
    if type(max_seconds) not in (int, float) or not isfinite(max_seconds) or not 0 <= max_seconds <= 60:
        raise ValueError("Use a reconstruction budget of zero to 60 seconds")
    started = monotonic()
    elapsed = lambda: monotonic() - started

    def notify(phase, message, **details):
        if on_progress is not None:
            on_progress({"phase": phase, "message": message, **details})

    def canceled():
        return interrupted is not None and interrupted()

    notify("observing", "Reading the reference image.")
    observations, proposal = observe_image(image_bytes, rectification=rectification, normalize_lighting=normalize_lighting)
    initial = reconstruct(proposal, node=node)
    provenance = initial["metadata"]["reconstruction"]
    provenance.update({field: observations[field] for field in ("reference", "analysis", "rectification")
                       if field in observations})
    initial = Open(initial)
    notify("initial", "Found editable objects. Checking the rendered draft.", diagram=deepcopy(initial))
    dimensions = observations.get("rectification", observations["reference"])
    frame = {axis: dimensions[axis] for axis in ("width", "height")}
    factor = observations.get("analysis", {}).get("native_units_per_pixel", 1)
    frame["native_units_per_pixel"] = factor

    best = initial
    initial_png = best_png = None
    initial_assessment = assessment = None
    compared_observations, compared_proposal = observations, proposal
    reinspection = []
    trajectory = []
    limitation = None
    stop = "trial_budget"
    attempted = set()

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
            reference_rgb = _working_rgb(image_bytes, rectification, normalize_lighting)
            initial_png = best_png = render_candidate(initial, frame)
            reinspection = reinspect_faint_connections(reference_rgb, observations, proposal, should_stop)
            compared_observations, compared_proposal = _with_confirmed_connections(observations, proposal, reinspection)
            initial_assessment = assessment = _assess_png(initial_png, frame, reference_rgb, compared_observations,
                                                           compared_proposal, recheck_rendered=bool(reinspection),
                                                           should_stop=should_stop)
        except (ValueError, RuntimeError, OSError, ImportError) as error:
            stop = "canceled" if canceled() else "feedback_unavailable"
            if stop != "canceled":
                limitation = str(error)[:500]

    if assessment is not None:
        for iteration in range(1, max_trials + 1):
            if should_stop():
                stop = "canceled" if canceled() else "time_budget"
                break
            action = None
            for candidate in _candidates(best, assessment, factor, reinspection):
                fingerprint = (candidate["kind"], _key(candidate["target"]),
                               () if candidate["kind"] == "restore_connection" else tuple(candidate["parameters"].items()))
                if fingerprint not in attempted:
                    attempted.add(fingerprint)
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
            notify("rendering", "Checking a local correction.", iteration=iteration, action=action)
            try:
                proposed = _apply(best, action)
                png = render_candidate(proposed, frame)
                trial = _assess_png(png, frame, reference_rgb, compared_observations, compared_proposal,
                                    recheck_rendered=bool(reinspection), should_stop=should_stop)
                trial_score = trial.score
                output_digest = sha256(png).hexdigest()
                reason = "canceled" if canceled() else _decision(assessment, trial, action)
                accepted = reason in ("structural_improvement", "outline_improvement",
                                      "typography_improvement", "marker_improvement", "material_improvement")
                if accepted:
                    best, best_png, assessment = proposed, png, trial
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
                      "rendered_sha256": output_digest, "elapsed_seconds": monotonic() - trial_started}
            trajectory.append(record)
            if accepted:
                notify("accepted", "An evidence-supported correction improved the draft.",
                       diagram=deepcopy(best), iteration=iteration, score=assessment.score)
            else:
                notify("evaluated", "Kept the existing draft.", iteration=iteration, reason=reason)
            if reason == "canceled":
                stop = reason
                break

    if canceled():
        stop = "canceled"
    ledger = list(assessment.ledger) if assessment is not None else []
    if limitation:
        ledger.append({"code": stop if assessment is None else "trial_unavailable", "severity": "review",
                       "target": None, "source_evidence": None, "rendered_evidence": {"detail": limitation}})
    # Keep source evidence, original compiler proposal, initial and best render
    # separately. None means no production render was available for that state.
    notify("finished", "The best editable draft is ready.", stop_reason=stop)
    return {
        "initial": initial, "diagram": best, "initial_png": initial_png, "png": best_png,
        "observations": observations, "proposal": proposal, "reinspection": reinspection,
        "ledger": ledger, "trajectory": trajectory,
        "initial_score": initial_assessment.score if initial_assessment is not None else None,
        "score": assessment.score if assessment is not None else None, "stop_reason": stop,
        "elapsed_seconds": elapsed(), "frame": frame,
    }
