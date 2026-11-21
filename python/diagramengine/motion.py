"""Author deterministic motion on the same native DiagramEngine document."""
from dataclasses import asdict, dataclass
from base64 import b64decode
from contextlib import contextmanager
from html import escape
from itertools import islice
import math
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
from typing import Literal

from . import Open, Render, _fail, _kernel


@dataclass(frozen=True)
class MotionKeyframe:
    """A sampled value at an explicit time in seconds."""
    time: float
    value: float | bool | str | tuple | list


@dataclass(frozen=True)
class MotionVariable:
    """A named runtime parameter with its admissible range and UI label."""
    name: str
    value: float
    minimum: float
    maximum: float
    label: str = ""
    unit: str = ""


@dataclass(frozen=True)
class MotionSignal:
    """A prepared numeric series for offline playback and live overrides."""
    name: str
    keyframes: tuple[MotionKeyframe, ...] | list[MotionKeyframe]
    interpolation: Literal["linear", "step"] = "linear"


@dataclass(frozen=True)
class MotionEvent:
    """A named timeline cue. Cues are data and never execute code."""
    name: str
    time: float
    label: str = ""


def MotionExpression(operation: Literal["time", "parameter", "signal", "add", "sub", "mul", "div",
                                       "neg", "sin", "cos", "sqrt", "atan2", "abs", "floor",
                                       "min", "max", "mod", "lt", "lte", "if", "event",
                                       "slider-crank", "cam-lift"],
                     *operands: float | bool | str | tuple) -> tuple:
    """Compose an allowlisted operation with literal values or expressions."""
    return (operation, *operands)


def SliderCrank(angle: float | tuple, crank_radius: float | tuple, rod_length: float | tuple,
                component: Literal["pin_lateral", "pin_axial", "piston_axial", "piston_displacement",
                                   "rod_angle", "rod_axial"] = "piston_displacement") -> tuple:
    """Rigid slider-crank channel, measured along or across the piston axis."""
    return MotionExpression("slider-crank", component, angle, crank_radius, rod_length)


def CamLift(angle: float | tuple, opening: float | tuple, duration: float | tuple, peak: float | tuple,
            period: float | tuple = math.tau) -> tuple:
    """Smooth periodic valve or follower lift with all angles in radians."""
    return MotionExpression("cam-lift", angle, opening, duration, peak, period)


@dataclass(frozen=True)
class MotionTrack:
    """One property on an existing typed node or connection identity."""
    kind: Literal["node", "edge"]
    target: str | int
    property: Literal["x", "y", "width", "height", "rotation", "scale", "opacity", "fill",
                      "stroke", "label", "value", "visible", "vertices", "waypoints"]
    keyframes: tuple[MotionKeyframe, ...] | list[MotionKeyframe] = ()
    expression: tuple | float | bool | str | None = None
    interpolation: Literal["linear", "step"] = "linear"
    prefix: str = ""
    suffix: str = ""
    decimals: int = 0


@dataclass(frozen=True)
class MotionTimeline:
    """A deterministic timeline in seconds with authored tracks and data."""
    duration: float
    tracks: tuple[MotionTrack, ...] | list[MotionTrack] = ()
    parameters: tuple[MotionVariable, ...] | list[MotionVariable] = ()
    signals: tuple[MotionSignal, ...] | list[MotionSignal] = ()
    events: tuple[MotionEvent, ...] | list[MotionEvent] = ()
    fps: int = 60
    rate: float = 1
    loop: bool = False


def WithMotion(document, MotionTimeline: MotionTimeline | None, *, node: str = "node", timeout: float = 60):
    """Return an editable diagram carrying a timeline. Pass None to remove it."""
    diagram = Open(document)
    if diagram["format"] != "DiagramEngine":
        _fail("Attach motion to an individual native diagram page")
    if MotionTimeline is not None:
        if not isinstance(MotionTimeline, globals()["MotionTimeline"]):
            _fail("Use the named MotionTimeline constructor")
        timeline = {"version": 1, **asdict(MotionTimeline)}
    else:
        timeline = None
    return Open(_kernel(dict(operation="withMotion", document=diagram, timeline=timeline), node, timeout))


def EvaluateMotion(document, time: float, parameters: dict[str, float] | None = None,
                   signals: dict[str, float] | None = None, *, node: str = "node", timeout: float = 60):
    """Sample value changes and reached cues at a specified elapsed time."""
    diagram = Open(document)
    if diagram["format"] != "DiagramEngine":
        _fail("Sample motion on an individual native diagram page")
    return _kernel(dict(operation="evaluateMotion", document=diagram, time=time,
                        parameters={} if parameters is None else parameters,
                        signals={} if signals is None else signals), node, timeout)


def SampleMotionSignal(name: str, times, function, interpolation: Literal["linear", "step"] = "linear"):
    """Evaluate caller-owned code now and retain only the resulting sampled values."""
    if not callable(function):
        _fail("SampleMotionSignal requires a callable")
    samples = tuple(islice(times, 4097))
    if not 1 <= len(samples) <= 4096:
        _fail("SampleMotionSignal accepts one to 4096 timestamps")
    return MotionSignal(name, tuple(MotionKeyframe(time, function(time)) for time in samples), interpolation)


_SNAPSHOT = """({time, parameters, signals, width, height}) => {
    const api = document.querySelector('[data-de-mount]').diagramEngine;
    api.SeekMotion(time, parameters, signals);
    const svg = document.querySelector('.de-motion-picture svg').cloneNode(true);
    svg.setAttribute('width', width);
    svg.setAttribute('height', height);
    return new XMLSerializer().serializeToString(svg);
}"""

_RASTERIZE = """async ({svg, width, height}) => {
    const picture = new Image();
    picture.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await picture.decode();
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const space = canvas.getContext('2d');
    space.fillStyle = '#ffffff';
    space.fillRect(0, 0, width, height);
    space.drawImage(picture, 0, 0, width, height);
    return canvas.toDataURL('image/png').split(',', 2)[1];
}"""


def _motion_html(document):
    return (
        '<!doctype html><html lang="en"><meta charset="utf-8">'
        """<meta http-equiv="Content-Security-Policy" content="default-src 'none'; """
        """script-src 'unsafe-inline'; style-src 'unsafe-inline'; """
        """img-src data:; worker-src blob:; connect-src 'none'; base-uri 'none'">"""
        '<title>' + escape(document["title"]) + '</title><body>'
        + str(Render(document, mode="reader")) + '</body></html>'
    )


@contextmanager
def _mp4_encoder(executable, target, fps, timeout):
    with TemporaryDirectory(prefix="diagramengine-motion-") as folder:
        stderr = Path(folder) / "encoder.log"
        with stderr.open("wb") as logfile:
            process = subprocess.Popen([executable, "-hide_banner", "-loglevel", "error", "-nostdin",
                "-f", "image2pipe", "-framerate", str(fps), "-c:v", "png", "-i", "pipe:0",
                "-an", "-c:v", "libx264", "-threads", "1", "-pix_fmt", "yuv420p",
                "-movflags", "+faststart", "-f", "mp4", "-y", str(target)],
                stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=logfile)
            try:
                yield process.stdin
                process.stdin.close()
                code = process.wait(timeout=timeout)
            finally:
                if process.poll() is None:
                    process.kill()
                    process.wait()
                if not process.stdin.closed:
                    process.stdin.close()
        if code != 0:
            _fail("MP4 encoder refused: " + stderr.read_text(encoding="utf-8", errors="replace")[:480])


def ExportMotion(document, path, *, format: Literal["svg", "png", "pdf", "mp4"] | None = None,
                 start: float = 0, stop: float | None = None, fps: int | None = None,
                 width: int = 1280, height: int = 720, parameters: dict[str, float] | None = None,
                 signals: dict[str, float] | None = None, channel: str | None = None,
                 ffmpeg: str | None = None, timeout: float = 60):
    """Export one displayed frame or a deterministically sampled MP4 range."""
    from .preview import _browser, _document, _page
    from time import monotonic

    value, _ = _document(document)
    motion = value["metadata"].get("diagramEngineMotion")
    if not isinstance(motion, dict):
        _fail("Motion export requires a native timeline")
    destination = Path(path)
    fmt = destination.suffix.lower().lstrip(".") if format is None else format
    if fmt not in ("svg", "png", "pdf", "mp4") or not destination.parent.is_dir():
        _fail("Motion export wants an existing parent and svg, png, pdf or mp4 output")
    if (type(width) is not int or type(height) is not int or not 160 <= width <= 2400 or
            not 160 <= height <= 2400 or type(timeout) not in (int, float) or not 0 < timeout <= 120):
        _fail("Motion export wants 160 to 2,400 pixels and a timeout of at most 120 seconds")
    if type(start) not in (int, float) or not math.isfinite(start) or not 0 <= start <= motion["duration"]:
        _fail("Motion export start time is outside the timeline")
    if channel not in (None, "chrome", "msedge"):
        _fail("Motion export uses Playwright Chromium, Chrome or Edge")
    times = [start]
    if fmt == "mp4":
        rate = min(motion["fps"], 30) if fps is None else fps
        last = motion["duration"] if stop is None else stop
        if (type(rate) is not int or not 1 <= rate <= 60 or type(last) not in (int, float) or
                not math.isfinite(last) or not start < last <= motion["duration"] or width % 2 or height % 2):
            _fail("MP4 requires an increasing time range, 1 to 60 fps and even dimensions")
        count = math.ceil((last-start)*rate)
        if count > 480 or count*width*height > 180_000_000:
            _fail("MP4 exceeds the 480-frame or 180-megapixel export budget. Export a shorter range or smaller frame.")
        times = [start+i/rate for i in range(count)]
        executable = shutil.which("ffmpeg" if ffmpeg is None else ffmpeg)
        if executable is None:
            _fail("MP4 export requires FFmpeg with libx264. Supply the executable through ffmpeg.")
    elif stop is not None or fps is not None or ffmpeg is not None:
        _fail("stop, fps and ffmpeg apply only to MP4")
    dimensions = {"width": width, "height": height}
    budget = monotonic()+timeout
    arguments = {"parameters": {} if parameters is None else parameters, "signals": {} if signals is None else signals}
    with TemporaryDirectory(prefix="diagramengine-render-", dir=destination.parent) as folder:
        target = Path(folder) / ("output." + fmt)
        with _browser(channel, math.ceil(timeout*1000)) as browser:
            with _page(browser, dimensions, math.ceil(timeout*1000), _motion_html(value)) as page:
                page.get_by_role("button", name="Motion", exact=True).click()
                page.wait_for_function("Boolean(document.querySelector('[data-de-mount]').diagramEngine.SeekMotion)")

                def snapshot(time):
                    if monotonic()>=budget:
                        _fail("Motion export exceeded its time budget")
                    return page.evaluate(_SNAPSHOT, {**arguments, **dimensions, "time": time})

                def png(time):
                    data = page.evaluate(_RASTERIZE, {**dimensions, "svg": snapshot(time)})
                    return b64decode(data)

                if fmt == "svg":
                    target.write_text(snapshot(start), encoding="utf-8")
                elif fmt == "png":
                    target.write_bytes(png(start))
                elif fmt == "pdf":
                    image = snapshot(start)
                    page.set_content('<style>html,body{margin:0}svg{display:block;width:100%;height:100%}</style>'+image)
                    page.pdf(path=target, width=f"{width}px", height=f"{height}px", print_background=True)
                else:
                    try:
                        with _mp4_encoder(executable, target, rate, max(1, budget-monotonic())) as pipe:
                            for time in times:
                                pipe.write(png(time))
                    except (OSError, subprocess.TimeoutExpired) as error:
                        _fail("MP4 encoder failed: " + str(error))
        target.replace(destination)
    return str(destination)


motion_exports = ("MotionKeyframe", "MotionVariable", "MotionSignal", "MotionEvent", "MotionExpression",
                  "MotionTrack", "MotionTimeline", "WithMotion", "EvaluateMotion", "SampleMotionSignal",
                  "ExportMotion", "SliderCrank", "CamLift")
