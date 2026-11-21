"""Native motion preserves the authored model and evaluates data at explicit times."""
from dataclasses import replace
import math
from pathlib import Path

import pytest

import diagramengine as de


def expression(operation, *arguments):
    return de.MotionExpression(operation, *arguments)


def native_motion():
    source = de.Diagram(
        [de.Node(1, "Numeric", metadata={"zero": -0.0}), de.Node("1", "String")],
        [de.Edge(1, 1, "1")], id="motion-check")
    signal = de.SampleMotionSignal("position", [0, 2], lambda time: 60 + time * 10)
    parameters = [de.MotionVariable("offset", 5, 0, 20, "Sensor offset", "mm")]
    tracks = [
        de.MotionTrack("node", 1, "x", [de.MotionKeyframe(0, -0.0), de.MotionKeyframe(2, 100)]),
        de.MotionTrack("node", "1", "value", expression=expression("add",
                       expression("signal", "position"), expression("parameter", "offset")),
                       suffix=" mm", decimals=2),
        de.MotionTrack("edge", 1, "visible", [de.MotionKeyframe(0, True), de.MotionKeyframe(1, False)],
                       interpolation="step"),
    ]
    timeline = de.MotionTimeline(2, tracks, parameters, [signal], [de.MotionEvent("at-half", 1, "Halfway")], fps=20)
    return source, timeline


def test_motion_clocks_editing_and_native_reconstruction(tmp_path):
    source, definition = native_motion()
    marked = de.WithMotion(source, definition)
    assert "diagramEngineMotion" not in source["metadata"]
    start = de.EvaluateMotion(marked, 0)
    assert math.copysign(1, start["changes"][0]["value"]) == -1
    result = de.EvaluateMotion(marked, 1, {"offset": 4}, {"position": 96.25})
    assert result["parameters"] == {"offset": 4} and result["signals"] == {"position": 96.25}
    assert result["changes"] == [
        {"kind": "node", "target": 1, "property": "x", "value": 50},
        {"kind": "node", "target": "1", "property": "value", "value": 100.25, "label": "100.25 mm"},
        {"kind": "edge", "target": 1, "property": "visible", "value": False},
    ]
    assert result["events"] == [{"name": "at-half", "time": 1, "label": "Halfway"}]
    offline = de.EvaluateMotion(marked, 1)
    assert offline["signals"] == {"position": 70}
    assert offline["changes"][1]["label"] == "75.00 mm"
    assert de.EvaluateMotion(marked, 1, {"offset": 4}, {"position": 96.25}) == result
    assert de.WithMotion(marked, None) == source
    assert de.EvaluateMotion(de.Rename(marked, "1", "renamed"), 1)["changes"][1]["target"] == "renamed"
    assert de.EvaluateMotion(de.Rename(marked, 1, "edge", kind="edge"), 1)["changes"][2]["target"] == "edge"
    reloaded = de.Open(de.Save(marked, tmp_path / "carrier.diagram.json"))
    assert de._native_json(reloaded) == de._native_json(marked)
    assert "MotionTimeline" in de.Discover() and "ExportMotion" in de.Discover()


def test_motion_refuses_invalid_ranges_tracks_and_expressions():
    source, definition = native_motion()
    marked = de.WithMotion(source, definition)
    for overrides, signals, message in (({"offset": 21}, None, "override is outside"),
                                         ({}, {"unknown": 5}, "unknown signal")):
        with pytest.raises(ValueError, match=message):
            de.EvaluateMotion(marked, 1, overrides, signals)
    with pytest.raises(ValueError, match="outside the timeline"):
        de.EvaluateMotion(marked, 2.01)
    for track, message in (
        (replace(definition.tracks[0], target="unseen"), "target is absent"),
        (replace(definition.tracks[0], keyframes=[de.MotionKeyframe(0, 1), de.MotionKeyframe(0, 2)]),
         "strictly increasing"),
        (replace(definition.tracks[0], keyframes=(), expression=expression("exec", "command")),
         "unknown operation"),
        (replace(definition.tracks[0], keyframes=(), expression=expression("parameter", "unknown")),
         "undeclared parameter"),
        (replace(definition.tracks[0], keyframes=(), expression=expression("sqrt", -1)), "finite number"),
    ):
        with pytest.raises(ValueError, match=message):
            de.WithMotion(source, replace(definition, tracks=[track]))
    with pytest.raises(ValueError, match="duplicate track"):
        de.WithMotion(source, replace(definition, tracks=[definition.tracks[0], definition.tracks[0]]))


def test_motion_refuses_invalid_exports_before_opening_a_browser(tmp_path):
    source, definition = native_motion()
    with pytest.raises(ValueError, match="requires a native timeline"):
        de.ExportMotion(source, tmp_path / "pose.svg")
    marked = de.WithMotion(source, definition)
    with pytest.raises(ValueError, match="outside the timeline"):
        de.ExportMotion(marked, tmp_path / "pose.svg", start=-.01)
    with pytest.raises(ValueError, match="only to MP4"):
        de.ExportMotion(marked, tmp_path / "pose.svg", fps=16)
    with pytest.raises(ValueError, match="requires an increasing time range"):
        de.ExportMotion(marked, tmp_path / "clip.mp4", stop=0, fps=16)
    assert not list(Path(tmp_path).iterdir())
