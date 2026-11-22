"""Reviewing raster crossings preserves source geometry and native graph state."""

from copy import deepcopy
import json
from pathlib import Path

import pytest

from diagramengine import Open
from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct
from diagramengine.reconstruction_crossing_review import crossing_review_ledger
from diagramengine.reconstruction_job import deliver_reconstruction
from diagramengine.reconstruction_scene import build_source_scene


FRAME = {"width": 320, "height": 240, "native_units_per_pixel": 2}
COORDINATES = {**FRAME, "space": "rectified_pixels", "origin": "top_left"}


def _draft():
    return reconstruct({
        "title": "Typed endpoints",
        "nodes": [
            {"id": "group", "label": "", "shape": "group", "x": 40, "y": 40, "width": 375, "height": 270},
            {"id": 1, "label": "Numeric", "parent": "group", "x": 100, "y": 100, "width": 100, "height": 60},
            {"id": "1", "label": "String", "x": 250, "y": 180, "width": 85, "height": 60},
        ],
        "connections": [],
    })


def _entry(identity="crossing-113-65"):
    return {"id": identity, "code": "source_crossing_unresolved", "source_evidence": {
        "id": identity, "straight_through": [{
            "ends": [{"region": 1, "anchor": {"side": "right", "offset": .5}, "arrowhead": True},
                     {"region": "1", "anchor": {"side": "left", "offset": .5}, "arrowhead": False}],
            "path": [[100, 65], [113, 65], [113, 105], [125, 105]], "width": 1.25, "color": "#4d3d89",
        }],
    }}


def test_scaled_waypoints_and_typed_geometry_are_detached_from_the_document():
    document = _draft()
    item = _entry()
    before = deepcopy((document, item))
    result, = crossing_review_ledger([item], document, FRAME, COORDINATES)
    evidence, = result["crossing_review"]["candidates"]
    assert result["crossing_review"]["status"] == "requires_confirmation"
    route = evidence["connection"]
    assert route == {
        "id": evidence["id"], "source": "1", "target": 1, "direction": "directed",
        "source_anchor": {"side": "left", "offset": .5}, "target_anchor": {"side": "right", "offset": .5},
        "routing": "orthogonal", "width": 2.5, "color": "#4d3d89", "waypoints": [[226, 210], [226, 130]],
    }
    assert evidence["path"] == [[250, 210], [226, 210], [226, 130], [200, 130]]
    assert evidence["frame"] == COORDINATES
    target = evidence["endpoints"]["target"]
    assert target["id"] == 1 and target["world_position"] == [100, 100]
    assert target["NodeParams"]["x"] == 60 and target["NodeParams"]["parent"] == "group"
    target["NodeParams"]["x"] = 23
    route["target_anchor"]["offset"] = 0
    assert (document, item) == before
    assert document["edges"] == []


def test_same_strand_keeps_one_identity_across_crossings_and_bidirectional_order():
    document = _draft()
    first, second = _entry("crossing-113-65"), _entry("crossing-113-89")
    for item in (first, second):
        item["source_evidence"]["straight_through"][0]["ends"][1]["arrowhead"] = True
    strand = second["source_evidence"]["straight_through"][0]
    strand["ends"].reverse()
    strand["path"].reverse()
    a, b = crossing_review_ledger([first, second], document, FRAME, COORDINATES)
    routes = [item["crossing_review"]["candidates"][0] for item in (a, b)]
    assert routes[0] == routes[1]
    assert routes[0]["connection"]["direction"] == "bidirectional"


@pytest.mark.parametrize(("frame", "scene"), [
    (None, COORDINATES),
    ({"width": 320, "height": 240}, COORDINATES),
    ({**FRAME, "native_units_per_pixel": 11}, {**COORDINATES, "native_units_per_pixel": 11}),
    (FRAME, {**COORDINATES, "native_units_per_pixel": 3}),
    (FRAME, {**COORDINATES, "origin": "bottom_left"}),
    (FRAME, None),
])
def test_refuses_missing_unsupported_or_conflicting_source_frames(frame, scene):
    result, = crossing_review_ledger([_entry()], _draft(), frame, scene)
    assert result["crossing_review"] == {"status": "unavailable", "reason": "invalid_source_frame"}


@pytest.mark.parametrize("case", ["missing_endpoint", "path_outside_frame", "markerless", "unknown_color", "diagonal"])
def test_refuses_unsupported_stroke_geometry_and_direction(case):
    item = _entry()
    strand = item["source_evidence"]["straight_through"][0]
    if case == "missing_endpoint":
        strand["ends"][0]["region"] = "deleted"
    elif case == "path_outside_frame":
        strand["path"][0][0] = -1
    elif case == "markerless":
        strand["ends"][0]["arrowhead"] = False
    elif case == "unknown_color":
        strand["color"] = object()
    else:
        strand["path"][1][1] = 66
    result, = crossing_review_ledger([item], _draft(), FRAME, COORDINATES)
    assert result["crossing_review"] == {"status": "unavailable", "reason": "unverified_strands"}


def test_worker_report_keeps_real_batch_crossing_candidates_out_of_the_native_draft(tmp_path, monkeypatch):
    pytest.importorskip("numpy")
    pytest.importorskip("PIL")
    raw = (Path(__file__).parent / "fixtures/reconstruction-benchmark/batch-release-states.png").read_bytes()
    observations, proposal = observe_image(raw, read_text=False)
    document = reconstruct(proposal)
    scene = build_source_scene(observations, proposal)
    findings = [{"id": row["id"], "code": "source_crossing_unresolved", "severity": "review",
                 "source_evidence": row} for row in observations["topology_ambiguities"]]
    result = {"diagram": document, "initial": document, "initial_png": None, "png": None,
              "source_scene": scene, "frame": {key: scene["coordinate_frame"][key] for key in FRAME},
              "proposal": proposal, "observations": observations, "ledger": findings, "trajectory": [],
              "reinspection": [], "phase_seconds": {}, "elapsed_seconds": 1, "issue_history": [],
              "score": {"structural_issues": 0}, "initial_score": {"structural_issues": 0},
              "stop_reason": "trial_budget", "ai": None}
    monkeypatch.setattr("diagramengine.reconstruction_optimizer.optimize_reconstruction", lambda *args, **kwargs: result)
    output = tmp_path / "candidate.json"
    artifacts = tmp_path / "artifacts"
    deliver_reconstruction(raw, output=output, evidence=artifacts, max_trials=0)
    payload = json.loads(output.read_bytes())
    native = payload["faithful"]["diagram"]
    assert len(native["edges"]) == len(document["edges"]) == 6
    assert native["nodes"] == document["nodes"] and native["edges"] == document["edges"]
    assert Open(artifacts / "final.diagram.json") == native
    assert native["metadata"]["reconstruction"]["optimization"]["ledger"] == findings
    ledger = payload["optimization"]["ledger"]
    assert ledger == json.loads((artifacts / "report.json").read_bytes())["ledger"]
    assert len(ledger) == 5
    assert all(row["crossing_review"]["status"] == "requires_confirmation" for row in ledger)
    candidates = [candidate for row in ledger for candidate in row["crossing_review"]["candidates"]]
    assert len({candidate["id"] for candidate in candidates}) == 5
    assert payload["optimization"]["score"] == result["score"]
