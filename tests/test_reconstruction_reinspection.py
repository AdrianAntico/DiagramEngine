"""Cross-filter provenance and transactional native checks for faint shafts."""

from copy import deepcopy
from pathlib import Path
from io import BytesIO

import pytest

from diagramengine import Port, Update
from diagramengine import reconstruction_reinspection as reader
from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct
from diagramengine.reconstruction_optimizer import _restore_connection

np = pytest.importorskip("numpy")
pytest.importorskip("PIL")
from PIL import Image


def _faint_flowchart():
    fixture = Path(__file__).parent / "fixtures" / "reconstruction-flowchart.png"
    with Image.open(fixture) as image:
        thumbnail = image.convert("RGB").resize((image.width // 2, image.height // 2), Image.Resampling.LANCZOS)
    output = BytesIO()
    thumbnail.save(output, format="PNG")
    evidence, proposal = observe_image(output.getvalue())
    return np.asarray(thumbnail), evidence, proposal


def test_both_scaled_readings_confirm_without_ocr_or_mutating_original(monkeypatch):
    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])
    pixels, evidence, proposal = _faint_flowchart()

    def unexpected_ocr(*_args, **_kwargs):
        pytest.fail("The geometry recheck should not run OCR")

    for name in ("_read_words", "_read_isolated_labels", "_read_isolated_digits",
                 "refine_record_labels", "read_frame_titles"):
        monkeypatch.setattr("diagramengine.raster_reconstruction." + name, unexpected_ocr)
    before = deepcopy((evidence, proposal))
    assert proposal["connections"] == [] and len(evidence["strokes"]) == 3
    confirmed = reader.reinspect_faint_connections(pixels, evidence, proposal, lambda: False)
    assert len(confirmed) == 3
    assert all(set(item["confirmations"]) == {"nearest", "lanczos"} for item in confirmed)
    assert [item["origin"] for item in confirmed] == evidence["strokes"]
    assert [item["connection"]["width"] for item in confirmed] == [1, 1, 1]
    assert [(item["connection"]["source"], item["connection"]["target"]) for item in confirmed] == [
        ("node-23-30", "node-182-30"), ("node-182-30", "node-342-30"), ("node-182-30", "node-182-135"),
    ]
    assert (evidence, proposal) == before


def test_disagreeing_resamples_do_not_attach_a_direction(monkeypatch):
    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])
    pixels, evidence, proposal = _faint_flowchart()
    read = reader._read_scaled

    def contradict(image, method):
        regions, strokes, scaled = read(image, method)
        if method == Image.Resampling.LANCZOS:
            opposite = scaled["connections"][0]
            opposite["source"], opposite["target"] = opposite["target"], opposite["source"]
            for endpoint in strokes[opposite["id"]]["ends"]:
                endpoint["arrowhead"] = not endpoint["arrowhead"]
        return regions, strokes, scaled

    monkeypatch.setattr(reader, "_read_scaled", contradict)
    confirmed = reader.reinspect_faint_connections(pixels, evidence, proposal, lambda: False)
    assert [item["origin"]["id"] for item in confirmed] == ["stroke-2", "stroke-3"]


def test_one_local_patch_keeps_existing_ports_and_unrelated_native_nodes(monkeypatch):
    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])
    pixels, evidence, proposal = _faint_flowchart()
    confirmed, *_ = reader.reinspect_faint_connections(pixels, evidence, proposal, lambda: False)
    initial = reconstruct(proposal)
    source = confirmed["connection"]["source"]
    original = Update(initial, target=source, ports=[Port("existing", side="right", offset=0.25)])
    unchanged = deepcopy(original)
    updated = _restore_connection(original, confirmed["connection"], confirmed["origin"])
    assert original == unchanged
    assert updated["id"] == original["id"]
    before, after = ({node["id"]: node for node in doc["nodes"]} for doc in (original, updated))
    assert before[source]["ports"] == after[source]["ports"][:-1]
    assert all(before[identity] == after[identity] for identity in before
               if identity not in (source, confirmed["connection"]["target"]))
    added, = updated["edges"]
    assert added["source"] == source and added["EdgeParams"]["direction"] == "directed"
    assert added["EdgeStyleParams"]["width"] == 1
    assert added["EdgeStyleParams"]["color"] == confirmed["origin"]["color"]


def test_rechecks_leave_shafts_near_ocr_text_unresolved(monkeypatch):
    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])
    pixels, evidence, proposal = _faint_flowchart()
    evidence["text"].append({"text": "approval", "bounds": [161, 47, 16, 10], "line": 0, "region": None})
    confirmed = reader.reinspect_faint_connections(pixels, evidence, proposal, lambda: False)
    assert [item["origin"]["id"] for item in confirmed] == ["stroke-2", "stroke-3"]


def test_isolated_crops_confirm_thin_routes_in_a_larger_image(monkeypatch):
    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])
    small, _, _ = _faint_flowchart()
    image = Image.new("RGB", (920, 690), "white")
    image.paste(Image.fromarray(small), (100, 140))
    output = BytesIO()
    image.save(output, format="PNG")
    evidence, proposal = observe_image(output.getvalue())
    confirmed = reader.reinspect_faint_connections(np.asarray(image), evidence, proposal, lambda: False)
    assert proposal["connections"] == [] and len(confirmed) == 3
    assert all(item["connection"]["source"].startswith("node-") for item in confirmed)
    for item in confirmed:
        nearest, lanczos = (item["confirmations"][method] for method in ("nearest", "lanczos"))
        assert nearest["working_crop"] == lanczos["working_crop"]
        assert 100 < nearest["working_crop"]["x"] < image.width
        assert item["origin"] in evidence["strokes"]


def test_local_probe_refuses_a_partially_visible_third_region():
    endpoints = [(30, 30, 50, 40), (150, 30, 50, 40)]
    assert reader._isolated_crop([], endpoints, 340, 280) == {"x": 18, "y": 18, "width": 194, "height": 64}
    assert reader._isolated_crop([(175, 66, 65, 40)], endpoints, 340, 280) is None
