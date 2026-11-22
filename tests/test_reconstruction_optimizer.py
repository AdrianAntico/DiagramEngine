"""Transaction and budget tests for the incremental reconstruction extension."""

from io import BytesIO
from unittest.mock import patch

import pytest

from diagramengine import Open
from diagramengine.reconstruction import reconstruct
from diagramengine.reconstruction_feedback import compare_region
from diagramengine.reconstruction_optimizer import _affected_objects, _apply, _assess, _caption_alignment
from diagramengine.reconstruction_optimizer import _hybrid_advice_window, _trial_identity, optimize_reconstruction

pytest.importorskip("numpy")
pytest.importorskip("PIL")
from PIL import Image, ImageDraw


_FRAME = {"width": 360, "height": 148, "native_units_per_pixel": 1}
_BOXES = [(30, 35, 124, 103), (226, 35, 320, 103)]


def _png(boxes, *, connection=False, head_length=12):
    image = Image.new("RGB", (_FRAME["width"], _FRAME["height"]), "white")
    draw = ImageDraw.Draw(image)
    for box in boxes:
        draw.rectangle(box, fill="#eef7ff", outline="#29465b", width=2)
    if connection:
        left, right = boxes[0][2], boxes[1][0]
        draw.line((left, 69, right, 69), fill="#182b44", width=2)
        draw.polygon([(right, 69), (right - head_length, 62), (right - head_length, 76)], fill="#182b44")
    buffer = BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def _from_document(document, *, offset=0, drop=False):
    def box(node):
        g = node["NodeParams"]
        x, y, w, h = (g[k] for k in ("x", "y", "width", "height"))
        return tuple(round(value) for value in (x + offset, y, x + offset + w, y + h))
    boxes = [box(node) for node in document["nodes"]]
    return boxes[:-1] if drop else boxes


def test_refinement_compiles_once_and_patches_only_the_matching_native_object(monkeypatch):
    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])
    source = _png(_BOXES)
    progress, rendered = [], []

    def render(document, frame):
        assert frame == _FRAME
        rendered.append(document)
        return _png(_from_document(document, offset=3))

    with patch("diagramengine.reconstruction_optimizer.reconstruct", wraps=reconstruct) as compile_initial:
        result = optimize_reconstruction(source, render, max_trials=1, on_progress=progress.append)
    assert compile_initial.call_count == 1
    assert result["score"]["geometry_error_px"] < result["initial_score"]["geometry_error_px"]
    assert result["score"]["pixel_error"] < result["initial_score"]["pixel_error"]
    entry, = result["trajectory"]
    assert entry["accepted"] and entry["action"]["kind"] == "align_outline"
    assert entry["prior_score"] == result["initial_score"]
    assert entry["reward"]["geometry_error_px"] > 0 and len(entry["rendered_sha256"]) == 64
    initial, patched = result["initial"], result["diagram"]
    assert patched["id"] == initial["id"] and patched["edges"] == initial["edges"]
    assert len(rendered) == 2 and Open(patched) == patched
    target = entry["action"]["target"]
    for before, after in zip(initial["nodes"], patched["nodes"]):
        if before["id"] != target:
            assert after == before
        else:
            assert after["NodeParams"] != before["NodeParams"]
            assert {key: value for key, value in after.items() if key != "NodeParams"} == {
                key: value for key, value in before.items() if key != "NodeParams"}
    assert result["initial_png"] != result["png"]
    staged = [event for event in progress if "diagram" in event]
    assert [event["phase"] for event in staged] == ["initial", "accepted"]
    assert staged[0]["diagram"] == initial
    assert staged[-1]["diagram"] == patched
    assert initial["metadata"]["reconstruction"]["reference"] == result["observations"]["reference"]


def test_trial_with_lost_observable_node_keeps_previous_bytes_and_identity(monkeypatch):
    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])
    calls = []

    def render(document, frame):
        calls.append(document)
        return _png(_from_document(document, offset=3, drop=len(calls) != 1))

    result = optimize_reconstruction(_png(_BOXES), render, max_trials=2)
    assert len(calls) == 3
    assert result["diagram"] == result["initial"]
    assert result["png"] == result["initial_png"]
    reasons = [item["reason"] for item in result["trajectory"]]
    assert reasons == ["structural_regression", "structural_regression"]
    assert all(not item["accepted"] for item in result["trajectory"])
    assert len({tuple(item["action"]["parameters"].items()) for item in result["trajectory"]}) == 2


def test_optional_vision_prioritizes_one_native_trial_and_falls_back_on_invalid_advice(monkeypatch):
    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])
    source = _png(_BOXES)

    def render(document, frame):
        assert frame == _FRAME
        return _png(_from_document(document, offset=3))

    baseline = optimize_reconstruction(source, render, max_trials=1)
    def infer(choice):
        return lambda *args, **options: {
            "ok": True, "local": True, "provider": "ollama", "model": "fixture:1", "finish_reason": "stop",
            "text": '{"choices":["' + choice + '"]}',
        }

    guided = optimize_reconstruction(source, render, max_trials=1, ai_model="fixture:1", ai_critique=True,
                                     ai_infer=infer("P2"))
    first, = guided["trajectory"]
    assert guided["initial"] == baseline["initial"]
    assert first["model_reordered"] and first["accepted"]
    assert first["action"]["target"] != baseline["trajectory"][0]["action"]["target"]
    assert [phase["phase"] for phase in guided["ai"]["phases"]] == ["source", "critique"]
    assert guided["diagram"]["edges"] == baseline["diagram"]["edges"]
    assert guided["score"]["geometry_error_px"] < guided["initial_score"]["geometry_error_px"]

    fallback = optimize_reconstruction(source, render, max_trials=1, ai_model="fixture:1", ai_critique=True,
                                       ai_infer=infer("fabricated"))
    assert fallback["ai"]["fallback"] and fallback["diagram"] == baseline["diagram"]
    assert fallback["trajectory"][0]["action"] == baseline["trajectory"][0]["action"]


def test_hybrid_only_advises_for_remaining_distinct_native_trials():
    repair = {"kind": "restore_connection", "target": "source-link", "parameters": {"width": 2}}
    first = {"kind": "align_outline", "target": "one", "parameters": {"x": 5},
             "evidence": {"bounds": (12, 32, 80, 45)}}
    variant = {**first, "parameters": {"x": 4}}
    second = {**first, "target": "two", "evidence": {"bounds": (136, 32, 80, 45)}}
    candidates = [repair, first, variant, second]
    tried = {_trial_identity(repair)}
    assert _hybrid_advice_window(candidates, set(), 4, 30, []) == ([], 0, "source_evidence_precedence")
    assert _hybrid_advice_window(candidates, tried, 1, 30, []) == ([], 0, "fewer_than_two_trials")
    assert _hybrid_advice_window(candidates[:-1], tried, 2, 30, []) == ([], 0, "fewer_than_two_choices")
    assert _hybrid_advice_window(candidates, tried, 3, 12, [{"elapsed_seconds": 5}]) == (
        [], 0, "budget_unavailable",
    )
    assert _hybrid_advice_window(candidates, tried, 3, 30, []) == ([first, second], 12, None)


def test_hybrid_uses_latest_accepted_render_in_one_advisory_episode(monkeypatch):
    from diagramengine import reconstruction_optimizer as optimizer

    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])
    source = _png([(23, 35, 72, 103), (106, 35, 155, 103),
                   (189, 35, 238, 103), (272, 35, 321, 103)])
    calls = []

    def render(document, frame):
        assert frame == _FRAME
        return _png(_from_document(document, offset=3))

    def defer_initial(candidates, attempted, remaining_trials, remaining_seconds, trajectory):
        if not trajectory:
            return [], 0, "source_evidence_precedence"
        return _hybrid_advice_window(candidates, attempted, remaining_trials, remaining_seconds, trajectory)

    def infer(request, *, timeout, interrupted):
        assert 0 < timeout <= 12 and not interrupted()
        calls.append(request)
        return {"ok": True, "local": True, "provider": "ollama", "model": "fixture:1",
                "finish_reason": "stop", "text": '{"choices":["P2"]}'}

    monkeypatch.setattr(optimizer, "_hybrid_advice_window", defer_initial)
    result = optimize_reconstruction(source, render, max_trials=4, max_seconds=30,
                                     ai_model="fixture:1", ai_critique=True, ai_infer=infer, ai_strategy="hybrid")
    advice = result["ai"]
    assert advice["strategy"] == "hybrid" and advice["episodes"] == 1 and advice["calls"] == len(calls) == 2
    assert advice["routing"] == [{"iteration": 1, "decision": "defer", "reason": "source_evidence_precedence"},
                                 {"iteration": 2, "decision": "advise", "reason": None}]
    first_trial, guided_trial, *_ = result["trajectory"]
    assert first_trial["accepted"] and guided_trial["accepted"] and guided_trial["model_reordered"]
    critique = advice["phases"][1]
    assert critique["phase"] == "critique" and critique["rendered_sha256"] == first_trial["rendered_sha256"]
    assert result["initial_png"] != result["png"] and len(result["trajectory"]) == 4


def test_hybrid_one_trial_keeps_native_repair_without_model_calls(monkeypatch):
    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])

    def render(document, frame):
        assert frame == _FRAME
        return _png(_from_document(document, offset=3))

    def infer(*args, **kwargs):
        pytest.fail("A single remaining trial cannot justify optional advice")

    source = _png(_BOXES)
    baseline = optimize_reconstruction(source, render, max_trials=1)
    result = optimize_reconstruction(source, render, max_trials=1, max_seconds=30,
                                     ai_model="fixture:1", ai_infer=infer, ai_strategy="hybrid")
    assert result["ai"]["status"] == "fewer_than_two_trials"
    assert result["ai"]["episodes"] == result["ai"]["calls"] == 0
    assert result["ai"]["phases"] == [] and result["ai"]["fallback"] is False
    assert result["diagram"] == baseline["diagram"]
    assert result["trajectory"][0]["action"] == baseline["trajectory"][0]["action"]


def test_source_stroke_can_recover_rendered_visibility_without_changing_the_edge(monkeypatch):
    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])

    def render(document, frame):
        width = document["edges"][0]["EdgeStyleParams"]["width"]
        return _png(_from_document(document), connection=width > 2)

    result = optimize_reconstruction(_png(_BOXES, connection=True), render, max_trials=2)
    assert result["initial_score"]["structural_issues"] == 1
    assert result["score"]["structural_issues"] == 0
    first = result["trajectory"][0]
    assert first["accepted"] and first["reason"] == "structural_improvement"
    assert first["action"]["kind"] == "clarify_connection"
    before, = result["initial"]["edges"]
    after, = result["diagram"]["edges"]
    assert before["EdgeStyleParams"]["width"] < after["EdgeStyleParams"]["width"]
    assert {k: v for k, v in before.items() if k != "EdgeStyleParams"} == {
        k: v for k, v in after.items() if k != "EdgeStyleParams"}
    assert result["initial"]["nodes"] == result["diagram"]["nodes"]


def test_stop_preserves_useful_compile_on_cancellation_and_missing_feedback(monkeypatch):
    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])
    source = _png(_BOXES)
    progress = []

    def unavailable(*_):
        raise RuntimeError("Capture unavailable")

    canceled = optimize_reconstruction(source, unavailable, on_progress=progress.append,
                                      interrupted=lambda: any(event["phase"] == "initial" for event in progress))
    assert canceled["stop_reason"] == "canceled"
    assert canceled["diagram"] == canceled["initial"]
    assert canceled["png"] is None and canceled["trajectory"] == []

    failed = optimize_reconstruction(source, unavailable)
    assert failed["stop_reason"] == "feedback_unavailable"
    assert failed["diagram"] == failed["initial"]
    assert failed["score"] is None and failed["ledger"][0]["code"] == "feedback_unavailable"

    expired = optimize_reconstruction(source, lambda doc, _: _png(_from_document(doc)), max_seconds=0)
    assert expired["stop_reason"] == "time_budget"
    assert expired["diagram"] == expired["initial"]
    assert expired["score"] is not None and expired["trajectory"] == []


def test_measured_arrow_size_changes_only_the_marker_extent(monkeypatch):
    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])

    def render(document, frame):
        marker = document["edges"][0]["EdgeParams"]["arrow_size"]
        return _png(_from_document(document), connection=True, head_length=round(marker * 2))

    result = optimize_reconstruction(_png(_BOXES, connection=True), render, max_trials=1)
    assert result["score"]["arrow_error_px"] < result["initial_score"]["arrow_error_px"]
    trial, = result["trajectory"]
    assert trial["reason"] == "marker_improvement" and trial["accepted"]
    initial, = result["initial"]["edges"]
    optimized, = result["diagram"]["edges"]
    assert initial["id"] == optimized["id"]
    assert initial["source"] == optimized["source"] and initial["target"] == optimized["target"]
    assert {key: val for key, val in initial["EdgeParams"].items() if key != "arrow_size"} == {
        key: val for key, val in optimized["EdgeParams"].items() if key != "arrow_size"}
    assert result["initial"]["nodes"] == result["diagram"]["nodes"]


def test_repeated_no_effect_renders_skip_reinspection_and_keep_issue_history(monkeypatch):
    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])
    from diagramengine.raster_reconstruction import observe_image

    source = _png(_BOXES)
    shifted = _png([(left + 4, top, right + 4, bottom) for left, top, right, bottom in _BOXES])
    with patch("diagramengine.reconstruction_optimizer.observe_image", wraps=observe_image) as inspect:
        result = optimize_reconstruction(source, lambda *_: shifted, max_trials=3)
    assert inspect.call_count == 2
    assert [row["reason"] for row in result["trajectory"]] == ["repeated_render"] * 3
    assert {entry["id"] for entry in result["issue_history"]} == {entry["id"] for entry in result["ledger"]}
    assert all(entry["open"] and entry["first_seen"] == 0 for entry in result["issue_history"])
    assert sum(len(entry["attempts"]) for entry in result["issue_history"]) == 3
    assert result["diagram"] == result["initial"]


def test_compare_region_detects_local_contour_failure_despite_identical_global_error():
    np = pytest.importorskip("numpy")
    reference = np.full((96, 136, 3), 255, dtype=np.uint8)
    reference[22:60, 24:34] = reference[22:60, 100:110] = 0
    before, after = reference.copy(), reference.copy()
    for pixels, left in ((before, 24), (after, 100)):
        pixels[22:60, left:left + 10] = 255
        pixels[22:60, left + 4:left + 14] = 0
    assert np.abs(before.astype("int16") - reference).sum() == np.abs(after.astype("int16") - reference).sum()
    bad = compare_region(reference, before, [20, 20, 20, 42], np)
    good = compare_region(reference, after, [20, 20, 20, 42], np)
    assert bad["edge_disagreement"] > good["edge_disagreement"] == 0
    assert bad["pixel_error"] > good["pixel_error"] == 0


def test_route_and_caption_edits_retain_ids_ports_and_literal_waypoints():
    proposal = {"title": "Two measured endpoints", "nodes": [
        {"id": 1, "label": "Entry", "x": 15, "y": 15, "width": 90, "height": 60},
        {"id": "1", "label": "Exit", "x": 215, "y": 15, "width": 90, "height": 60},
    ], "connections": [{"id": 1, "source": 1, "target": "1", "label": "Reads",
                         "direction": "directed", "waypoints": [[140, 45], [180, 75]],
                         "source_anchor": {"side": "right", "offset": .5},
                         "target_anchor": {"side": "left", "offset": .5}}]}
    value = reconstruct(proposal)
    action = {"kind": "smooth_connector", "target": 1, "parameters": {"routing": "curve"}}
    curved = _apply(value, action)
    caption = _apply(curved, {"kind": "align_caption", "target": 1, "parameters": {"label_offset_x": 4}})
    edge = value["edges"][0]
    assert caption["edges"][0] == {**edge, "EdgeParams": {**edge["EdgeParams"],
                                                          "routing": "curve", "label_offset_x": 4}}
    assert caption["nodes"] == curved["nodes"] == value["nodes"]
    assert _affected_objects(value, action) == [{"kind": "edge", "id": 1}]
    assert _caption_alignment({"caption": {"text": "Reads", "plate": [10, 20, 30, 32]}},
                              {"caption": {"text": "Reads", "plate": [8, 17, 28, 29]}},
                              "Reads") == ((2, 3), [8, 17, 22, 15])
    assert _caption_alignment(None, {}, "Reads") is None


def test_group_frame_patch_keeps_children_in_world_space_and_refuses_displacement():
    value = reconstruct({"title": "Frame", "connections": [], "nodes": [
        {"id": 1, "label": "Outer", "x": 10, "y": 10, "width": 300, "height": 210, "shape": "group"},
        {"id": "1", "label": "Inner", "x": 30, "y": 60, "width": 180, "height": 130, "shape": "group", "parent": 1},
        {"id": "leaf", "label": "Leaf", "x": 60, "y": 100, "width": 82, "height": 64, "parent": "1"},
    ]})
    action = {"kind": "align_group_frame", "target": 1,
              "parameters": {"x": 12, "y": 13, "width": 294, "height": 205}}
    revised = _apply(value, action)
    old, new = (diagram["nodes"][1]["NodeParams"] for diagram in (value, revised))
    assert (new["x"], new["y"]) == (old["x"] - 2, old["y"] - 3)
    assert revised["nodes"][2] == value["nodes"][2]
    assert revised["edges"] == value["edges"]
    assert _affected_objects(value, action) == [{"kind": "node", "id": 1}, {"kind": "node", "id": "1"}]
    with pytest.raises(ValueError, match="displace a child"):
        _apply(value, {**action, "parameters": {**action["parameters"], "width": 60}})


def test_exact_antiparallel_match_reserves_the_observed_edge():
    regions = [{"id": str(i), "bounds": [i * 100, 20, 70, 45]} for i in range(2)]
    observations = {"regions": regions, "strokes": [], "text": []}
    nodes = [{"id": region["id"], "label": "", "shape": "rectangle"} for region in regions]
    forward = {"id": "a", "source": "0", "target": "1", "direction": "directed"}
    reverse = {"id": "b", "source": "1", "target": "0", "direction": "directed"}
    expected = {"nodes": nodes, "connections": [forward, reverse]}
    actual = {"nodes": nodes, "connections": [{**reverse, "id": "render-first"}]}
    result = _assess(observations, expected, observations, actual, 0.0, None, None)
    assert result.issues == {("connection_unmatched", "edge", ("s", "a"))}


def test_timeout_after_render_does_not_start_another_perception_pass(monkeypatch):
    from diagramengine.raster_reconstruction import observe_image

    clock = [10.0]
    monkeypatch.setattr("diagramengine.reconstruction_optimizer.monotonic", lambda: clock[0])
    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])
    calls = []

    def render(document, _):
        calls.append(document)
        if len(calls) == 2:
            clock[0] += 6
        return _png(_from_document(document, offset=3))

    with patch("diagramengine.reconstruction_optimizer.observe_image", wraps=observe_image) as inspect:
        result = optimize_reconstruction(_png(_BOXES), render, max_seconds=5)
    assert inspect.call_count == 2 and len(calls) == 2
    assert result["stop_reason"] == result["trajectory"][0]["reason"] == "time_budget"
    assert result["initial"] == result["diagram"]


def test_invalid_renderer_bytes_are_never_published_as_image_evidence(monkeypatch):
    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])
    result = optimize_reconstruction(_png(_BOXES), lambda *_: b"not a PNG")
    assert result["stop_reason"] == "feedback_unavailable"
    assert result["initial_png"] is None and result["png"] is None
    assert result["initial"] == result["diagram"]


def test_only_byte_identical_label_interiors_keep_a_verified_read():
    np = pytest.importorskip("numpy")
    region = {"id": "shape", "bounds": [10, 10, 98, 57]}
    word = {"region": "shape", "line": 0, "bounds": [31, 28, 45, 12], "text": "Archive"}
    exact = {"regions": [region], "text": [word], "strokes": []}
    node = {"id": "shape", "label": "Archive", "shape": "rectangle"}
    proposal = {"nodes": [node], "connections": []}
    bad = {"nodes": [{**node, "label": "Archlve"}], "connections": []}
    bad_read = {**exact, "text": [{**word, "text": "Archlve"}]}
    pixels = np.full((80, 130, 3), 220, dtype=np.uint8)
    initial = _assess(exact, proposal, exact, proposal, 0., pixels, pixels)
    rendered = pixels.copy()
    rendered[20, 10] = 0  # Outside the node's interior.
    stable = _assess(exact, proposal, bad_read, bad, 0., pixels, rendered,
                    previous=initial, previous_rgb=pixels)
    assert stable.issues == set() and stable.retained_text == ("shape",)
    rendered[33, 35] = 0  # Inside the known glyph area.
    changed = _assess(exact, proposal, bad_read, bad, 0., pixels, rendered,
                     previous=initial, previous_rgb=pixels)
    assert changed.retained_text == ()
    assert changed.issues == {("rendered_text_differs", "node", ("s", "shape"))}
