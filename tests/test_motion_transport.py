import os
import shutil
import subprocess

import pytest

import diagramengine as de
from diagramengine.motion import _scheduled_frames, _video_segments


def specimen(clock=True):
    variable = de.MotionVariable("rpm", 15, 0, 6500, "Rotation speed", "rpm")
    position = de.MotionTrack("node", "pin", "rotation",
                              expression=de.MotionExpression("mul", 90, de.MotionExpression("time")))
    return de.WithMotion(de.Diagram([de.Node("pin", "Pin")], id="transport-study"), de.MotionTimeline(
        8, [position], [variable], loop=True, clock=de.MotionClock("rpm", 15) if clock else None))


def test_clock_round_trip_and_off_grid_sampling(tmp_path):
    document = specimen()
    path = tmp_path / "clock.json"
    de.Save(document, path)
    live = de.EvaluateMotion(de.Open(path), 3.123, {"rpm": 37})
    original = de.EvaluateMotion(document, 3.123)
    assert live["changes"] == original["changes"]
    assert live["parameters"] == {"rpm": 37}
    assert original["parameters"] == {"rpm": 15}
    assert de.Open(path)["metadata"]["diagramEngineMotion"]["clock"] == {"parameter": "rpm", "reference": 15}
    assert "clock" not in specimen(False)["metadata"]["diagramEngineMotion"]
    assert "MotionClock" in de.Discover() and "MotionPlaybackSegment" in de.Discover()


def test_clock_validation_and_segment_phase():
    document = specimen()
    motion = document["metadata"]["diagramEngineMotion"]
    segments = [de.MotionPlaybackSegment(1, .1, {"rpm": 150}),
                de.MotionPlaybackSegment(2, .125, {"rpm": 240})]
    schedule, seconds = _video_segments(motion, 7.5, segments, {})
    actual = list(_scheduled_frames(motion, schedule, 2, 6))
    assert [t for t, _ in actual] == [7.5, 0, .5, 1.5, 2.5, 3.5]
    assert [options["rpm"] for _, options in actual] == [150, 150, 240, 240, 240, 240]
    assert seconds == 3
    with pytest.raises(ValueError, match="Playback override"):
        _video_segments(motion, 0, [de.MotionPlaybackSegment(2, parameters={"rpm": -300})], {})
    with pytest.raises(ValueError, match="speed parameter"):
        de.WithMotion(document, de.MotionTimeline(1, events=[de.MotionEvent("cue", .8)],
                                                  clock=de.MotionClock("undeclared", 1)))
    with pytest.raises(ValueError, match="nonnegative"):
        de.WithMotion(document, de.MotionTimeline(1, events=[de.MotionEvent("cue", .8)],
            parameters=[de.MotionVariable("rpm", 0, -1, 10)], clock=de.MotionClock("rpm", 1)))


def test_scheduled_export_is_bounded_before_browser(tmp_path):
    document = specimen()
    with pytest.raises(ValueError, match="gigapixel"):
        de.ExportMotion(document, tmp_path / "too-long.mp4", fps=60, width=1920, height=1080,
                        playback=[de.MotionPlaybackSegment(30, parameters={"rpm": 600})])
    with pytest.raises(ValueError, match="Omit stop"):
        de.ExportMotion(document, tmp_path / "both.mp4", stop=1, playback=[de.MotionPlaybackSegment(1)])


def test_installed_r_clock_writes_same_native_document(tmp_path):
    library = os.getenv("DIAGRAMENGINE_R_LIBRARY")
    rscript = shutil.which("Rscript")
    if not library or not rscript:
        pytest.skip("requires installed R in DIAGRAMENGINE_R_LIBRARY")
    document = specimen()
    script = tmp_path / "clock.R"
    result = tmp_path / "clock.json"
    script.write_text("""args <- commandArgs(trailingOnly = TRUE)
library(DiagramEngine, lib.loc = args[[1]])
pose <- MotionTrack("node", "pin", "rotation", expression = MotionExpression("mul", 90, MotionExpression("time")))
rpm <- MotionVariable("rpm", 15, 0, 6500, "Rotation speed", "rpm")
chart <- WithMotion(Diagram(list(Node("pin", "Pin")), id = "transport-study"),
                    MotionTimeline(8, list(pose), list(rpm), loop = TRUE, clock = MotionClock("rpm", 15)))
stopifnot("MotionPlaybackSegment" %in% names(Discover()))
Save(chart, args[[2]])
""", encoding="utf-8")
    subprocess.run([rscript, str(script), library, str(result)], check=True, timeout=30,
                   stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    assert de.Open(result) == document
