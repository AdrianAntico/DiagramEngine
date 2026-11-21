"""Bounded, evidence-driven refinements of one editable native reconstruction."""

from collections import Counter, defaultdict
from copy import deepcopy
from dataclasses import dataclass
from io import BytesIO
from math import isfinite
from statistics import median
from time import monotonic

from . import EdgeStyleParams, NodeParams, NodeStyleParams, Open, Update, _key
from .image_review import _overlap_fraction
from .raster_reconstruction import (
    _decode_raster, _paper_illumination, _raster_dependencies, _rectify, observe_image,
)
from .reconstruction import reconstruct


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


def _region_pairs(reference, rendered):
    """Only admit mutual best footprints that are separated from the alternatives."""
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


def _color_distance(first, second):
    return sum(abs(int(first[i:i + 2], 16) - int(second[i:i + 2], 16))
               for i in (1, 3, 5)) / (3 * 255)


def _text_by_region(observations):
    regions = defaultdict(list)
    for word in observations["text"]:
        if word.get("region") is not None and word["bounds"][2] > 0 and word["bounds"][3] > 0:
            regions[word["region"]].append(word)
    return regions


def _text_height(expected, actual, label):
    """Measure comparable OCR glyphs without competing transcriptions."""
    if len(expected) != len(actual) or not 1 <= len(expected) <= 20:
        return None
    one, two = (sorted(rows, key=lambda item: (item["line"], item["bounds"][0])) for rows in (expected, actual))
    if (" ".join(row["text"] for row in one) != label or
            [row["text"] for row in one] != [row["text"] for row in two] or
            len({row["line"] for row in one}) != len({row["line"] for row in two})):
        return None
    return tuple(median(row["bounds"][3] for row in words) for words in (one, two))


def _assess(observations, proposal, rendered_observations, rendered_proposal, pixel_error):
    source = {item["id"]: item for item in observations["regions"]}
    rendered = {item["id"]: item for item in rendered_observations["regions"]}
    expected_nodes = {item["id"]: item for item in proposal["nodes"]}
    actual_nodes = {item["id"]: item for item in rendered_proposal["nodes"]}
    pairs = _region_pairs(source.values(), rendered.values())
    reversed_pairs = {render_id: source_id for source_id, render_id in pairs.items()}
    ledger, issues, matches = [], set(), {}
    source_text, rendered_text = _text_by_region(observations), _text_by_region(rendered_observations)
    typography, unmatched_connections = {}, {}
    geometry = style = label_error = 0.0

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
            heights = _text_height(source_text[identity], rendered_text[actual_id], label)
            if heights and min(heights) >= 4:
                typography[identity] = heights
                discrepancy = abs(heights[0] - heights[1])
                label_error += discrepancy
                if discrepancy >= 1:
                    record("glyph_size_differs", "geometry", "node", identity,
                           {**evidence, "glyph_height": heights[0]}, {**measured, "glyph_height": heights[1]})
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
        actual = peers.pop(0)
        detected = {"connection": actual, "stroke": actual_strokes.get(actual["id"])}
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
        ledger, issues, matches, typography, unmatched_connections,
        {"structural_issues": counts["structure"], "matched_regions": len(matches),
         "geometry_error_px": geometry / max(1, len(matches)), "style_error": style / max(1, len(matches)),
         "label_error_px": label_error / max(1, len(matches)), "pixel_error": pixel_error},
    )


def _adjust_color(native, source, rendered):
    return "#" + "".join(f"{min(255, max(0, int(native[i:i + 2], 16) + int(source[i:i + 2], 16) - int(rendered[i:i + 2], 16))):02x}"
                         for i in (1, 3, 5))


def _candidates(document, assessment, factor):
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
            desired, actual = assessment.label_metrics[identity]
            if abs(desired - actual) >= 1:
                size = style["font_size"]
                ratio = max(0.85, min(1.15, desired / actual))
                value = round(max(6, min(100, size * ratio)), 2)
                if value != size:
                    actions.append((abs(desired - actual) * 0.5,
                                    {"kind": "calibrate_label", "target": identity,
                                     "parameters": {"font_size": value}, "evidence": evidence}))

    for edge in document["edges"]:
        identity = edge["id"]
        evidence = assessment.unmatched_connections.get(identity)
        if evidence is not None and evidence["stroke"].get("width", 0) >= 1:
            # Probe visibility of a link already sourced from a measured stroke.
            # Acceptance still requires the corresponding relationship to become
            # observable. No endpoint, port, or graph claim is added or changed.
            width = edge["EdgeStyleParams"]["width"]
            for delta in (0.5, 1):
                value = min(20, width + delta * factor)
                if value != width:
                    actions.append((1000 - delta, {"kind": "clarify_connection", "target": identity,
                                    "parameters": {"width": value}, "evidence": evidence}))
    actions.sort(key=lambda item: -item[0])
    return [action for _, action in actions]


def _apply(document, action):
    identity = action["target"]
    kind = "edge" if action["kind"] == "clarify_connection" else "node"
    item = next(item for item in document[kind + "s"] if _key(item["id"]) == _key(identity))
    constructors = {"align_outline": NodeParams, "clarify_connection": EdgeStyleParams}
    constructor = constructors.get(action["kind"], NodeStyleParams)
    parameter = constructor.__name__
    value = constructor(**{**item[parameter], **action["parameters"]})
    return Update(document, target=identity, kind=kind, **{parameter: value})


def _decision(previous, candidate, action):
    if candidate.issues - previous.issues:
        return "structural_regression"
    if previous.issues - candidate.issues:
        return "structural_improvement"
    if action["kind"] == "clarify_connection":
        return "link_still_unobserved"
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
        if abs(label_gain) <= 0.0001 and old["style_error"] - new["style_error"] > 0.0001:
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


def _assess_png(png, frame, reference_rgb, observations, proposal):
    np, Image = _raster_dependencies()
    if not isinstance(png, bytes) or len(png) > 8 * 1024 * 1024:
        raise ValueError("The candidate renderer must return bounded PNG bytes")
    rendered, image_format = _decode_raster(BytesIO(png), Image)
    if image_format != "PNG" or rendered.size != (frame["width"], frame["height"]):
        raise ValueError("The candidate must use the same pixel frame as the reference")
    rendered_evidence, rendered_proposal = observe_image(png)
    error = float(np.abs(np.subtract(reference_rgb, np.asarray(rendered), dtype=np.int16)).mean() / 255)
    return _assess(observations, proposal, rendered_evidence, rendered_proposal, error)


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
    trajectory = []
    limitation = None
    stop = "trial_budget"
    attempted = set()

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
            initial_assessment = assessment = _assess_png(initial_png, frame, reference_rgb, observations, proposal)
        except (ValueError, RuntimeError, OSError, ImportError) as error:
            stop = "canceled" if canceled() else "feedback_unavailable"
            if stop != "canceled":
                limitation = str(error)[:500]

    if assessment is not None:
        for iteration in range(1, max_trials + 1):
            if canceled() or elapsed() >= max_seconds:
                stop = "canceled" if canceled() else "time_budget"
                break
            action = None
            for candidate in _candidates(best, assessment, factor):
                fingerprint = candidate["kind"], _key(candidate["target"]), tuple(candidate["parameters"].items())
                if fingerprint not in attempted:
                    attempted.add(fingerprint)
                    action = candidate
                    break
            if action is None:
                stop = "converged" if not trajectory or trajectory[-1]["accepted"] else "no_improving_candidate"
                break
            trial_started = monotonic()
            trial_score = None
            accepted = False
            notify("rendering", "Checking a local correction.", iteration=iteration, action=action)
            try:
                proposed = _apply(best, action)
                png = render_candidate(proposed, frame)
                trial = _assess_png(png, frame, reference_rgb, observations, proposal)
                trial_score = trial.score
                reason = "canceled" if canceled() else _decision(assessment, trial, action)
                accepted = reason in ("structural_improvement", "outline_improvement",
                                      "typography_improvement", "material_improvement")
                if accepted:
                    best, best_png, assessment = proposed, png, trial
            except (ValueError, RuntimeError, OSError, ImportError) as error:
                reason = "canceled" if canceled() else "trial_unavailable"
                limitation = str(error)[:500] if reason != "canceled" else None
            record = {"iteration": iteration, "action": action, "accepted": accepted, "reason": reason,
                      "score": trial_score, "elapsed_seconds": monotonic() - trial_started}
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
        "observations": observations, "proposal": proposal, "ledger": ledger, "trajectory": trajectory,
        "initial_score": initial_assessment.score if initial_assessment is not None else None,
        "score": assessment.score if assessment is not None else None, "stop_reason": stop,
        "elapsed_seconds": elapsed(),
    }
