"""Transaction and budget tests for the incremental reconstruction extension."""

from io import BytesIO
from unittest.mock import patch

import pytest

from diagramengine import Open
from diagramengine.reconstruction import reconstruct
from diagramengine.reconstruction_optimizer import optimize_reconstruction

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
