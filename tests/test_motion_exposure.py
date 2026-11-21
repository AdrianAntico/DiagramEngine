"""Verify schedule-aware subframes and the observable video exposure."""
import os
import shutil
import subprocess

import pytest

import diagramengine as de
from diagramengine.motion import _exposed_frames, _schedule_sampler, _video_segments


def scene():
    paper = de.Node("paper", "", NodeParams=de.NodeParams(x=0, y=0, width=400, height=220),
        NodeStyleParams=de.NodeStyleParams(fill="#ffffff", border_width=0, shadow=False))
    label = de.Node("readout", "MEASURE A", NodeParams=de.NodeParams(x=72, y=38, width=256, height=42),
        NodeStyleParams=de.NodeStyleParams(font_size=27, fill="#ffffff", color="#10151a",
                                         border_width=0, shadow=False))
    disk = de.Node("disk", "", NodeParams=de.NodeParams(x=40, y=127, width=44, height=44, shape="ellipse"),
        NodeStyleParams=de.NodeStyleParams(fill="#ea2931", border_width=0, shadow=False))
    lamp = de.Node("lamp", "", NodeParams=de.NodeParams(x=342, y=39, width=40, height=36),
        NodeStyleParams=de.NodeStyleParams(fill="#e7492a", border_width=0, shadow=False))
    tracks = [
        de.MotionTrack("node", "lamp", "fill",
                       [de.MotionKeyframe(0, "#e7492a"), de.MotionKeyframe(.2, "#179b58")],
                       interpolation="step"),
        de.MotionTrack("node", "disk", "x", [de.MotionKeyframe(0, 40), de.MotionKeyframe(.5, 306)]),
        de.MotionTrack("node", "readout", "label",
                       [de.MotionKeyframe(0, "MEASURE A"), de.MotionKeyframe(.2, "MEASURE B")],
                       interpolation="step"),
    ]
    return de.WithMotion(de.Diagram([paper, label, disk, lamp], id="exposure-test"),
                         de.MotionTimeline(.6, tracks))


def test_exposure_samples_piecewise_playback_and_uses_exact_center():
    doc = scene()
    native = doc["metadata"]["diagramEngineMotion"]
    segments, seconds = _video_segments(native, .05,
        [de.MotionPlaybackSegment(.2), de.MotionPlaybackSegment(.2, .5)], {})
    sample = _schedule_sampler(native, segments)
    aperture = de.MotionExposure(shutter=1, samples=4)
    frames = list(_exposed_frames(sample, seconds, 10, 4, aperture))
    samples, center = frames[2]
    assert center == (.25, {})
    assert [pose for pose, _ in samples] == pytest.approx([.2125, .2375, .25625, .26875])
    first, _ = frames[0]
    assert [pose for pose, _ in first] == pytest.approx([.05625, .06875, .08125, .09375])
    assert "MotionExposure" in de.Discover()


def test_exposure_refusals_are_preflight(tmp_path):
    native = scene()
    with pytest.raises(ValueError, match="only to MP4"):
        de.ExportMotion(native, tmp_path / "bad.svg", exposure=de.MotionExposure())
    with pytest.raises(ValueError, match="MotionExposure"):
        de.ExportMotion(native, tmp_path / "bad.mp4", exposure=de.MotionExposure(shutter=0))
    with pytest.raises(ValueError, match="including subframes"):
        de.ExportMotion(native, tmp_path / "bad.mp4", width=1920, height=1080, fps=60,
            playback=[de.MotionPlaybackSegment(15)], exposure=de.MotionExposure())
    assert not list(tmp_path.iterdir())


def test_decoded_exposure_spreads_motion_and_keeps_requested_center_cues(tmp_path):
    ffmpeg = shutil.which(os.getenv("DIAGRAMENGINE_TEST_FFMPEG", "ffmpeg"))
    if ffmpeg is None:
        pytest.skip("FFmpeg with libx264 is required for the decoded video witness")
    pytest.importorskip("playwright.sync_api")
    native = scene()
    width, height = 320, 180
    normal = tmp_path / "normal.mp4"
    exposed = tmp_path / "exposed.mp4"
    held = tmp_path / "held.mp4"
    arguments = {"width": width, "height": height, "fps": 10, "ffmpeg": ffmpeg, "timeout": 35,
                 "channel": os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL", "chrome")}
    de.ExportMotion(native, normal, **arguments)
    de.ExportMotion(native, exposed, exposure=de.MotionExposure(shutter=1), **arguments)
    de.ExportMotion(native, held, exposure=de.MotionExposure(shutter=1, hold_cues=True), **arguments)

    def frame(path):
        raw = subprocess.run([ffmpeg, "-hide_banner", "-loglevel", "error", "-threads", "1",
            "-i", str(path), "-vf", "select=eq(n\\,2)", "-frames:v", "1",
            "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"], check=True,
            capture_output=True, timeout=10, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).stdout
        assert len(raw) == width*height*3
        chroma, text, green = set(), set(), set()
        for y in range(height):
            for x in range(width):
                i = 3*(y*width+x)
                r, g, b = raw[i:i+3]
                if y>80 and r-g>30 and r-b>30:
                    chroma.add(x)
                if y<78 and max(r,g,b)<105:
                    text.add((x,y))
                if y<78 and g-r>80 and g-b>40:
                    green.add((x,y))
        return chroma, text, green

    sharp_disk, sharp_text, sharp_cue = frame(normal)
    blurred_disk, center_text, averaged_cue = frame(exposed)
    held_disk, held_text, held_cue = frame(held)
    assert len(blurred_disk) >= 1.55*len(sharp_disk) > 30
    assert len(held_disk) >= 1.55*len(sharp_disk)
    assert len(center_text & sharp_text)/len(center_text | sharp_text) > .92
    assert len(held_text & sharp_text)/len(held_text | sharp_text) > .92
    assert not averaged_cue
    assert len(held_cue & sharp_cue)/len(held_cue | sharp_cue) > .9
