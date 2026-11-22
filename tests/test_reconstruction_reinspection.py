"""Cross-filter provenance and transactional native checks for faint shafts."""

from copy import deepcopy
from pathlib import Path
from io import BytesIO

import pytest

from diagramengine import Port, Update
from diagramengine import reconstruction_reinspection as reader
from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct
from diagramengine.reconstruction_feedback import action_region
from diagramengine.reconstruction_optimizer import _restore_connection, _trial_identity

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


def _relations(records):
    return [(item["source"], item["target"], item["direction"]) for item in records]


_MEASURED_FIRST = ("node-23-30", "node-182-30", "directed")
_REINSPECTED_HORIZONTAL = ("node-182-30", "node-342-30", "directed")
_REINSPECTED_VERTICAL = ("node-182-30", "node-182-135", "directed")


def test_both_scaled_readings_confirm_without_ocr_or_mutating_original(monkeypatch):
    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])
    pixels, evidence, proposal = _faint_flowchart()

    def unexpected_ocr(*_args, **_kwargs):
        pytest.fail("The geometry recheck should not run OCR")

    for name in ("_read_words", "_read_isolated_labels", "_read_isolated_digits",
                 "refine_record_labels", "read_frame_titles"):
        monkeypatch.setattr("diagramengine.raster_reconstruction." + name, unexpected_ocr)
    before = deepcopy((evidence, proposal))
    assert _relations(proposal["connections"]) == [_MEASURED_FIRST]
    confirmed = reader.reinspect_faint_connections(pixels, evidence, proposal, lambda: False)
    assert _relations(item["connection"] for item in confirmed) == [_REINSPECTED_HORIZONTAL, _REINSPECTED_VERTICAL]
    assert all(set(item["confirmations"]) == {"nearest", "lanczos"} for item in confirmed)
    assert all(item["origin"] in evidence["strokes"] and item["origin"]["proposal_connection"] is None
               for item in confirmed)
    assert [item["connection"]["width"] for item in confirmed] == [1, 1]
    assert (evidence, proposal) == before


def test_disagreeing_resamples_do_not_attach_a_direction(monkeypatch):
    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])
    pixels, evidence, proposal = _faint_flowchart()
    read = reader._read_scaled

    def contradict(image, method):
        regions, strokes, scaled = read(image, method)
        if method == Image.Resampling.LANCZOS:
            opposite = next(edge for edge in scaled["connections"] if strokes[edge["id"]]["axis"] == "vertical")
            opposite["source"], opposite["target"] = opposite["target"], opposite["source"]
            for endpoint in strokes[opposite["id"]]["ends"]:
                endpoint["arrowhead"] = not endpoint["arrowhead"]
        return regions, strokes, scaled

    monkeypatch.setattr(reader, "_read_scaled", contradict)
    confirmed = reader.reinspect_faint_connections(pixels, evidence, proposal, lambda: False)
    assert _relations(item["connection"] for item in confirmed) == [_REINSPECTED_HORIZONTAL]


def test_one_local_patch_keeps_existing_ports_and_unrelated_native_nodes(monkeypatch):
    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])
    pixels, evidence, proposal = _faint_flowchart()
    confirmed, *_ = reader.reinspect_faint_connections(pixels, evidence, proposal, lambda: False)
    initial = reconstruct(proposal)
    source = confirmed["connection"]["source"]
    existing = next(node for node in initial["nodes"] if node["id"] == source)["ports"]
    original = Update(initial, target=source, ports=[*(Port(**port) for port in existing),
                                                    Port("existing", side="right", offset=0.25)])
    unchanged = deepcopy(original)
    updated = _restore_connection(original, confirmed["connection"], confirmed["origin"])
    assert original == unchanged
    assert updated["id"] == original["id"]
    before, after = ({node["id"]: node for node in doc["nodes"]} for doc in (original, updated))
    assert before[source]["ports"] == after[source]["ports"][:-1]
    assert all(before[identity] == after[identity] for identity in before
               if identity not in (source, confirmed["connection"]["target"]))
    *retained, added = updated["edges"]
    assert retained == original["edges"]
    assert added["source"] == source and added["EdgeParams"]["direction"] == "directed"
    assert added["EdgeStyleParams"]["width"] == 1
    assert added["EdgeStyleParams"]["color"] == confirmed["origin"]["color"]
    assert added["metadata"]["reconstructionReinspection"]["source_width_px"] == 1


def test_rechecks_leave_shafts_near_ocr_text_unresolved(monkeypatch):
    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])
    pixels, evidence, proposal = _faint_flowchart()
    evidence["text"].append({"text": "approval", "bounds": [303, 47, 16, 10], "line": 0, "region": None})
    confirmed = reader.reinspect_faint_connections(pixels, evidence, proposal, lambda: False)
    assert _relations(item["connection"] for item in confirmed) == [_REINSPECTED_VERTICAL]


def test_isolated_crops_confirm_thin_routes_in_a_larger_image(monkeypatch):
    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])
    small, _, _ = _faint_flowchart()
    image = Image.new("RGB", (920, 690), "white")
    image.paste(Image.fromarray(small), (100, 140))
    output = BytesIO()
    image.save(output, format="PNG")
    evidence, proposal = observe_image(output.getvalue())
    confirmed = reader.reinspect_faint_connections(np.asarray(image), evidence, proposal, lambda: False)
    assert _relations(proposal["connections"]) == [("node-123-170", "node-282-170", "directed")]
    assert _relations(item["connection"] for item in confirmed) == [
        ("node-282-170", "node-442-170", "directed"),
        ("node-282-170", "node-282-275", "directed"),
    ]
    for item in confirmed:
        nearest, lanczos = (item["confirmations"][method] for method in ("nearest", "lanczos"))
        assert nearest["working_crop"] == lanczos["working_crop"]
        assert 100 < nearest["working_crop"]["x"] < image.width
        assert item["origin"] in evidence["strokes"]


def test_local_probe_refuses_a_partially_visible_third_region():
    endpoints = [(30, 30, 50, 40), (150, 30, 50, 40)]
    assert reader._isolated_crop([], endpoints, 340, 280) == {"x": 18, "y": 18, "width": 194, "height": 64}
    assert reader._isolated_crop([(175, 66, 65, 40)], endpoints, 340, 280) is None


def test_nested_harbor_keeps_three_independently_measured_head_directions(monkeypatch):
    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])
    fixture = Path(__file__).parent / "fixtures" / "reconstruction-benchmark" / "harbor-resilience.png"
    evidence, proposal = observe_image(fixture.read_bytes())
    with Image.open(fixture) as image:
        pixels = np.asarray(image.convert("RGB"))
    confirmed = reader.reinspect_faint_connections(pixels, evidence, proposal, lambda: False)
    relations = _relations(item["connection"] for item in confirmed)
    assert relations == [("node-103-169", "node-244-169", "directed"),
                         ("node-435-169", "node-656-169", "directed"),
                         ("node-656-169", "node-656-251", "directed")]
    assert [item["connection"]["width"] for item in confirmed] == [1, 1, 1]
    assert all(item["confirmations"]["nearest"]["stroke"]["width"] == 2 for item in confirmed)
    assert [item["confirmations"]["lanczos"]["stroke"]["width"] for item in confirmed] == [4, 4, 2]
    for item in confirmed:
        crop = item["confirmations"]["nearest"]["working_crop"]
        action = {"kind": "restore_connection", "evidence": item}
        assert action_region(action) == [crop[key] for key in ("x", "y", "width", "height")]
        unverified = deepcopy(action)
        unverified["evidence"]["confirmations"]["lanczos"]["working_crop"] = {**crop, "x": crop["x"] + 1}
        assert action_region(unverified) is None

    read = reader._read_scaled

    def dilate_both(image, method):
        regions, strokes, scaled = read(image, method)
        if method == Image.Resampling.NEAREST:
            for stroke in strokes.values():
                if stroke["axis"] == "horizontal":
                    stroke["width"] = 3
        return regions, strokes, scaled

    monkeypatch.setattr(reader, "_read_scaled", dilate_both)
    assert _relations(item["connection"] for item in reader.reinspect_faint_connections(
        pixels, evidence, proposal, lambda: False)) == relations[2:]


def test_unrelated_protection_updates_do_not_retry_an_identical_heading():
    initial = {"kind": "recover_heading", "target": "heading", "parameters": {
        "add_nodes": [{"id": "heading", "label": "Summary"}], "protected_edges": ["first"],
    }}
    guarded = deepcopy(initial)
    guarded["parameters"]["protected_edges"].append("new verified edge")
    assert _trial_identity(initial) == _trial_identity(guarded)
    guarded["parameters"]["add_nodes"][0]["label"] = "Different heading"
    assert _trial_identity(initial) != _trial_identity(guarded)
