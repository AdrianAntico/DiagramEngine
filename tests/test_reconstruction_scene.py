"""Regression tests for retained raster evidence and localized reinterpretation."""

from copy import deepcopy
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path

import pytest

from diagramengine import ReconstructRaster
from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction_reinspection import reinspect_faint_connections
from diagramengine.reconstruction_scene import build_source_scene, enrich_source_scene


FIXTURE = Path(__file__).parent / "fixtures" / "reconstruction-flowchart.png"


def test_installed_raster_result_binds_scene_objects_to_native_ids(monkeypatch):
    pytest.importorskip("numpy")
    pytest.importorskip("PIL")
    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [
        {"text": "Collect", "x": 65, "y": 89, "w": 40, "h": 12, "line": 0},
    ])
    result = ReconstructRaster(FIXTURE)
    scene = result["source_scene"]
    assert scene["reference"]["sha256"] == sha256(FIXTURE.read_bytes()).hexdigest()
    assert scene["coordinate_frame"]["space"] == "source_pixels"
    assert scene["observations"]["regions"] == result["observations"]["regions"]
    assert {item["id"] for item in scene["objects"]} == {node["id"] for node in result["document"]["nodes"]}
    reading, = scene["observations"]["text"]
    shape = next(item for item in scene["objects"] if item["id"] == reading["region"])
    assert reading["text"] == "Collect" and reading["confidence"] is None
    assert shape["text_readings"] == [reading["id"]] and shape["draft_label"] == "Collect"
    assert len(scene["relationships"]) == 3
    assert all(item["status"] == "supported" for item in scene["relationships"])
    assert {item["stroke"] for item in scene["relationships"]} == {
        item["id"] for item in scene["observations"]["strokes"]
    }
    assert all("proposal_connection" not in item for item in scene["observations"]["strokes"])


def test_rectified_frame_and_inferred_group_are_recorded_separately():
    observations = {
        "reference": {"sha256": "origin", "format": "JPEG", "width": 1200, "height": 900},
        "rectification": {"width": 400, "height": 300, "source_corners": [[7, 3], [500, 9], [491, 395], [8, 409]]},
        "analysis": {"native_units_per_pixel": 1.5, "working_rgb_sha256": "working"},
        "regions": [
            {"id": "outer", "bounds": [10, 10, 300, 200], "containing_region": None},
            {"id": "inner", "bounds": [30, 70, 90, 45], "containing_region": "outer"},
        ],
        "text": [{"text": "Audit", "bounds": [65, 85, 32, 10], "line": 0, "region": "inner", "confidence": 85}],
        "strokes": [{"id": "stroke-1", "axis": "horizontal", "ends": [], "proposal_connection": None}],
    }
    proposal = {"nodes": [
        {"id": "outer", "shape": "group", "label": ""},
        {"id": "inner", "shape": "ellipse", "label": "Audit", "parent": "outer", "fill": "#123456"},
    ], "connections": []}
    scene = build_source_scene(observations, proposal)
    assert scene["coordinate_frame"] == {"space": "rectified_pixels", "origin": "top_left", "width": 400,
                                         "height": 300, "native_units_per_pixel": 1.5}
    assert scene["rectification"]["source_corners"] == observations["rectification"]["source_corners"]
    assert scene["analysis"]["working_rgb_sha256"] == "working"
    assert scene["observations"]["regions"][1]["bounds"] == [30, 70, 90, 45]
    assert scene["objects"][1]["draft_style"]["fill"] == "#123456"
    assert scene["objects"][1]["parent"] == "outer"
    assert scene["observations"]["text"][0]["confidence"] == 85
    relationship, = scene["relationships"]
    assert relationship["status"] == "unresolved"
    assert relationship["source"] is relationship["target"] is relationship["direction"] is None
    observations["regions"][1]["bounds"][0] = 90
    assert scene["observations"]["regions"][1]["bounds"][0] == 30
    assert json.loads(json.dumps(scene, allow_nan=False)) == scene


def test_local_directional_evidence_is_appended_without_replacing_original(monkeypatch):
    np = pytest.importorskip("numpy")
    pytest.importorskip("PIL")
    from PIL import Image

    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])
    with Image.open(FIXTURE) as image:
        thumbnail = image.convert("RGB").resize((image.width // 2, image.height // 2), Image.Resampling.LANCZOS)
    source = BytesIO()
    thumbnail.save(source, format="PNG")
    observations, proposal = observe_image(source.getvalue())
    scene = build_source_scene(observations, proposal)
    saved = deepcopy(scene)
    confirmed, *_ = reinspect_faint_connections(np.asarray(thumbnail), observations, proposal, lambda: False)
    retained = enrich_source_scene(scene, [confirmed])
    assert scene == saved
    assert all(retained[key] is scene[key] for key in scene if key != "refinements")
    assert scene["relationships"][0]["direction"] is None
    assert len(retained["refinements"]) == 1
    refinement = retained["refinements"][0]
    assert refinement["stroke"] == confirmed["origin"]["id"]
    assert refinement["relationship"]["status"] == "supported"
    assert refinement["relationship"]["direction"] == "directed"
    assert set(refinement["witnesses"]) == {"nearest", "lanczos"}
    assert all(witness["units_per_working_pixel"] == 2 for witness in refinement["witnesses"].values())
    assert enrich_source_scene(retained, [confirmed]) is retained

    altered = deepcopy(confirmed)
    altered["origin"]["width"] = 2
    with pytest.raises(ValueError, match="unchanged unresolved"):
        enrich_source_scene(scene, [altered])

    reversed_witness = deepcopy(confirmed)
    lanczos = reversed_witness["confirmations"]["lanczos"]
    lanczos["source"], lanczos["target"] = lanczos["target"], lanczos["source"]
    with pytest.raises(ValueError, match="agreeing directional"):
        enrich_source_scene(scene, [reversed_witness])

    conflicting_id = deepcopy(confirmed)
    conflicting_id["connection"]["id"] = "another-native-connection"
    with pytest.raises(ValueError, match="conflicts"):
        enrich_source_scene(retained, [conflicting_id])
