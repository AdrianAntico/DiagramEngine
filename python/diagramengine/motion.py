"""Author deterministic motion on the same native DiagramEngine document."""
from dataclasses import asdict, dataclass
from bisect import bisect_right
from base64 import b64decode
from contextlib import contextmanager
from html import escape
from itertools import islice
import math
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
from time import monotonic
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
                                       "slider-crank", "cam-lift", "fixed-joint", "revolute-joint",
                                       "prismatic-joint", "four-bar", "points"],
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


def FixedJoint(parent_x: float | tuple, parent_y: float | tuple, parent_angle: float | tuple,
               offset_x: float | tuple, offset_y: float | tuple, local_angle: float | tuple = 0,
               component: Literal["x", "y", "rotation"] = "x") -> tuple:
    """Transform a rigid child offset or orientation into its parent's frame, in radians."""
    return MotionExpression("fixed-joint", component, parent_x, parent_y, parent_angle,
                            offset_x, offset_y, local_angle)


def RevoluteJoint(angle: float | tuple, anchor_x: float | tuple, anchor_y: float | tuple,
                  offset_x: float | tuple = 0, offset_y: float | tuple = 0,
                  component: Literal["x", "y", "rotation"] = "x") -> tuple:
    """Rotate a local attachment about a fixed pivot, with angles in radians."""
    return MotionExpression("revolute-joint", component, angle, anchor_x, anchor_y, offset_x, offset_y)


def PrismaticJoint(displacement: float | tuple, axis_angle: float | tuple,
                   anchor_x: float | tuple, anchor_y: float | tuple,
                   component: Literal["x", "y", "rotation"] = "x") -> tuple:
    """Move along a declared axis through a pivot, with angles in radians."""
    return MotionExpression("prismatic-joint", component, displacement, axis_angle, anchor_x, anchor_y)


def FourBar(angle: float | tuple, ground_length: float | tuple, crank_length: float | tuple,
            coupler_length: float | tuple, rocker_length: float | tuple,
            assembly: Literal["open", "crossed"] = "open",
            component: Literal["crank_pin_x", "crank_pin_y", "rocker_pin_x", "rocker_pin_y",
                               "coupler_angle", "rocker_angle"] = "rocker_pin_x") -> tuple:
    """Solve the selected planar assembly with fixed pivots at (0, 0) and (ground_length, 0)."""
    return MotionExpression("four-bar", component, assembly, angle, ground_length, crank_length,
                            coupler_length, rocker_length)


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
class MotionClock:
    """Bind the transport speed to a nonnegative parameter at a reference value."""
    parameter: str
    reference: float


@dataclass(frozen=True)
class MotionPlaybackSegment:
    """An interval of video time at a constant playback rate and parameter setting."""
    seconds: float
    rate: float = 1
    parameters: dict[str, float] | None = None


@dataclass(frozen=True)
class MotionExposure:
    """Sample an interval around each video frame, with optional sharp text."""
    shutter: float = .5
    samples: int = 5
    sharp_text: bool = True
    hold_cues: bool = False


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
    clock: MotionClock | None = None


def WithMotion(document, MotionTimeline: MotionTimeline | None, *, node: str = "node", timeout: float = 60):
    """Return an editable diagram carrying a timeline. Pass None to remove it."""
    diagram = Open(document)
    if diagram["format"] != "DiagramEngine":
        _fail("Attach motion to an individual native diagram page")
    if MotionTimeline is not None:
        if not isinstance(MotionTimeline, globals()["MotionTimeline"]):
            _fail("Use the named MotionTimeline constructor")
        if MotionTimeline.clock is not None and not isinstance(MotionTimeline.clock, MotionClock):
            _fail("Use the named MotionClock constructor")
        timeline = {"version": 1, **asdict(MotionTimeline)}
        if timeline["clock"] is None:
            del timeline["clock"]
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


def SampleMotionSignal(name: str, times, signal_function, interpolation: Literal["linear", "step"] = "linear"):
    """Evaluate caller-owned code now and retain only the resulting sampled values."""
    if not callable(signal_function):
        _fail("SampleMotionSignal requires a callable")
    samples = tuple(islice(times, 4097))
    if not 1 <= len(samples) <= 4096:
        _fail("SampleMotionSignal accepts one to 4096 timestamps")
    return MotionSignal(name, tuple(MotionKeyframe(time, signal_function(time)) for time in samples), interpolation)


_SNAPSHOT = """({time, parameters, signals, width, height}) => {
    const api = document.querySelector('[data-de-mount]').diagramEngine;
    api.SeekMotion(time, parameters, signals);
    return api.MotionFrameSVG(width, height);
}"""

_PREPARE_RASTER = """({width, height, exposed}) => {
    const api = document.querySelector('[data-de-mount]').diagramEngine;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const surface = canvas.getContext('2d', {alpha: false});
    const scratch = exposed ? document.createElement('canvas') : null;
    if (scratch) {
        scratch.width = width;
        scratch.height = height;
    }
    const plate = scratch?.getContext('2d', {alpha: false});
    const picture = new Image();
    const isolateText = 'svg{background:transparent!important} ' +
        ':is(path,rect,circle,ellipse,polygon,polyline,line,image,use):not(defs *){visibility:hidden!important}';
    async function render([time, parameters], signals, css = '', held = null) {
        if (held) api._motionExposureFrame(time, parameters, signals, held);
        else api.SeekMotion(time, parameters, signals);
        let svg = api.MotionFrameSVG(width, height);
        if (css) {
            const root = svg.indexOf('>')+1;
            svg = svg.slice(0, root) + '<style>' + css + '</style>' + svg.slice(root);
        }
        picture.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        await picture.decode();
    }
    function opaque(context) {
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, width, height);
        context.drawImage(picture, 0, 0, width, height);
    }
    window.diagramEngineCapture = async ({samples, center, signals, mime, sharpText, holdCues}) => {
        if (samples.length===1 && !center) {
            await render(samples[0], signals);
            opaque(surface);
        } else {
            const held = holdCues ? api._motionExposureFrame(center[0], center[1], signals, null, false) : null;
            for (let i=0; i<samples.length; i++) {
                await render(samples[i], signals, sharpText ? 'text{visibility:hidden!important}' : '', held);
                opaque(plate);
                surface.globalAlpha = 1/(i+1);
                surface.drawImage(scratch, 0, 0);
            }
            surface.globalAlpha = 1;
            if (sharpText) {
                await render(center, signals, isolateText);
                surface.drawImage(picture, 0, 0);
            }
        }
        return canvas.toDataURL(mime, .96).split(',', 2)[1];
    };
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
def _mp4_encoder(executable, target, fps, deadline):
    with TemporaryDirectory(prefix="diagramengine-motion-") as folder:
        stderr = Path(folder) / "encoder.log"
        with stderr.open("wb") as logfile:
            flags = (subprocess.CREATE_NO_WINDOW | subprocess.BELOW_NORMAL_PRIORITY_CLASS
                     if hasattr(subprocess, "CREATE_NO_WINDOW") else 0)
            process = subprocess.Popen([executable, "-hide_banner", "-loglevel", "error", "-nostdin",
                "-f", "image2pipe", "-framerate", str(fps), "-c:v", "mjpeg", "-threads", "1", "-i", "pipe:0",
                "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-threads", "1",
                "-filter_threads", "1", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
                "-f", "mp4", "-y", str(target)], stdin=subprocess.PIPE, stdout=subprocess.DEVNULL,
                stderr=logfile, creationflags=flags)
            try:
                yield process.stdin
                process.stdin.close()
                code = process.wait(timeout=max(1, deadline-monotonic()))
            finally:
                if process.poll() is None:
                    process.kill()
                    process.wait()
                if not process.stdin.closed:
                    process.stdin.close()
        if code != 0:
            _fail("MP4 encoder refused: " + stderr.read_text(encoding="utf-8", errors="replace")[:480])


def _video_segments(motion, start, playback, parameters):
    if not isinstance(playback, (list, tuple)) or not 1 <= len(playback) <= 32:
        _fail("MP4 playback needs one to 32 named MotionPlaybackSegment records")
    clock = motion.get("clock")
    variables = {item["name"]: item for item in motion["parameters"]}
    if not isinstance(parameters, dict):
        _fail("Motion parameters must be a named record")
    default_parameters = dict(parameters)
    duration = motion["duration"]
    loop = motion["loop"]
    elapsed = 0.
    phase = start
    planned = []
    for item in playback:
        if (not isinstance(item, MotionPlaybackSegment) or type(item.seconds) not in (int, float) or
                not 0 < item.seconds <= 120 or type(item.rate) not in (int, float) or
                not .01 <= item.rate <= 16 or (item.parameters is not None and not isinstance(item.parameters, dict))):
            _fail("MotionPlaybackSegment needs positive seconds and a playback rate from 0.01 to 16")
        values = {**default_parameters, **(item.parameters or {})}
        for name, value in values.items():
            variable = variables.get(name)
            if variable is None or type(value) not in (int, float) or not variable["minimum"] <= value <= variable["maximum"]:
                _fail("Playback override is invalid for " + str(name))
        scale = item.rate
        if clock:
            name = clock["parameter"]
            scale *= values.get(name, variables[name]["value"])/clock["reference"]
        planned.append((elapsed, elapsed+item.seconds, phase, scale, values))
        elapsed += item.seconds
        advanced = phase+item.seconds*scale
        phase = advanced % duration if loop else min(duration, advanced)
    return planned, elapsed


def _schedule_sampler(motion, planned):
    duration = motion["duration"]
    loop = motion["loop"]
    starts = [item[0] for item in planned]

    def sample(elapsed):
        begin, _, phase, scale, values = planned[bisect_right(starts, elapsed)-1]
        time = phase+(elapsed-begin)*scale
        return (time % duration if loop else min(time, duration)), values

    return sample


def _scheduled_frames(motion, planned, fps, count):
    sample = _schedule_sampler(motion, planned)
    return (sample(i/fps) for i in range(count))


def _exposed_frames(sample, seconds, fps, count, exposure):
    for i in range(count):
        center_time = i/fps
        span = exposure.shutter/fps
        lower = max(0., center_time-span/2)
        upper = min(seconds, center_time+span/2)
        delta = (upper-lower)/exposure.samples
        samples = [sample(lower+(j+.5)*delta) for j in range(exposure.samples)]
        yield samples, sample(center_time) if exposure.sharp_text or exposure.hold_cues else None


def ExportMotion(document, path, *, format: Literal["svg", "png", "pdf", "mp4"] | None = None,
                 start: float = 0, stop: float | None = None, fps: int | None = None,
                 width: int = 1280, height: int = 720, parameters: dict[str, float] | None = None,
                 signals: dict[str, float] | None = None, channel: str | None = None,
                 ffmpeg: str | None = None, timeout: float = 60,
                 playback: tuple[MotionPlaybackSegment, ...] | list[MotionPlaybackSegment] | None = None,
                 exposure: MotionExposure | None = None):
    """Export a sampled still frame or MP4 with optional subframe exposure."""
    from .preview import _browser, _document, _page

    value, _ = _document(document)
    motion = value["metadata"].get("diagramEngineMotion")
    if not isinstance(motion, dict):
        _fail("Motion export requires a native timeline")
    destination = Path(path)
    fmt = destination.suffix.lower().lstrip(".") if format is None else format
    if fmt not in ("svg", "png", "pdf", "mp4") or not destination.parent.is_dir():
        _fail("Motion export wants an existing parent and svg, png, pdf or mp4 output")
    if (type(width) is not int or type(height) is not int or not 160 <= width <= 2400 or
            not 160 <= height <= 2400 or type(timeout) not in (int, float) or not 0 < timeout <= 240):
        _fail("Motion export wants 160 to 2,400 pixels and a timeout of at most 240 seconds")
    if type(start) not in (int, float) or not math.isfinite(start) or not 0 <= start <= motion["duration"]:
        _fail("Motion export start time is outside the timeline")
    if channel not in (None, "chrome", "msedge"):
        _fail("Motion export uses Playwright Chromium, Chrome or Edge")
    arguments = {"parameters": {} if parameters is None else parameters, "signals": {} if signals is None else signals}
    if fmt == "mp4":
        if exposure is not None and (not isinstance(exposure, MotionExposure) or
                type(exposure.shutter) not in (int, float) or not 0 < exposure.shutter <= 1 or
                type(exposure.samples) is not int or not 2 <= exposure.samples <= 8 or
                type(exposure.sharp_text) is not bool or type(exposure.hold_cues) is not bool):
            _fail("MotionExposure needs a shutter fraction in (0, 1], two to eight samples and Boolean cue/text options")
        rate = min(motion["fps"], 30) if fps is None else fps
        if type(rate) is not int or not 1 <= rate <= 60 or width % 2 or height % 2:
            _fail("MP4 requires 1 to 60 fps and even dimensions")
        if playback is None:
            last = motion["duration"] if stop is None else stop
            if type(last) not in (int, float) or not start < last <= motion["duration"]:
                _fail("MP4 requires an increasing time range within the timeline")
            seconds = last-start
            transport = {**motion, "loop": False}
            planned = [(0., seconds, start, 1., arguments["parameters"])]
        else:
            if stop is not None:
                _fail("MP4 playback schedules set their own length. Omit stop.")
            planned, seconds = _video_segments(motion, start, playback, arguments["parameters"])
            transport = motion
        count = math.ceil(seconds*rate)
        passes = 1 if exposure is None else exposure.samples+int(exposure.sharp_text)
        if count > 1440 or count*width*height*passes > 2_800_000_000:
            _fail("MP4 exceeds the 1,440-frame or 2.8-gigapixel render budget including subframes. "
                  "Use a shorter range, smaller frame or fewer exposure samples.")
        if exposure is None:
            frames = (([pose], None) for pose in _scheduled_frames(transport, planned, rate, count))
        else:
            frames = _exposed_frames(_schedule_sampler(transport, planned), seconds, rate, count, exposure)
        executable = shutil.which("ffmpeg" if ffmpeg is None else ffmpeg)
        if executable is None:
            _fail("MP4 export requires FFmpeg with libx264. Supply the executable through ffmpeg.")
    elif any(value is not None for value in (stop, fps, ffmpeg, playback, exposure)):
        _fail("stop, fps, ffmpeg, playback and exposure apply only to MP4")
    dimensions = {"width": width, "height": height}
    budget = monotonic()+timeout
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

                def raster(samples, center, mime):
                    if monotonic() >= budget:
                        _fail("Motion export exceeded its time budget")
                    data = page.evaluate("options => window.diagramEngineCapture(options)",
                                         {"samples": samples, "center": center, "signals": arguments["signals"],
                                          "sharpText": exposure is not None and exposure.sharp_text,
                                          "holdCues": exposure is not None and exposure.hold_cues, "mime": mime})
                    return b64decode(data)

                if fmt in ("png", "mp4"):
                    page.evaluate(_PREPARE_RASTER, {**dimensions, "exposed": exposure is not None})

                if fmt == "svg":
                    target.write_text(snapshot(start), encoding="utf-8")
                elif fmt == "png":
                    target.write_bytes(raster([(start, arguments["parameters"])], None, "image/png"))
                elif fmt == "pdf":
                    image = snapshot(start)
                    page.set_content('<style>html,body{margin:0}svg{display:block;width:100%;height:100%}</style>'+image)
                    page.pdf(path=target, width=f"{width}px", height=f"{height}px", print_background=True)
                else:
                    try:
                        with _mp4_encoder(executable, target, rate, budget) as pipe:
                            for samples, center in frames:
                                pipe.write(raster(samples, center, "image/jpeg"))
                    except (OSError, subprocess.TimeoutExpired) as error:
                        _fail("MP4 encoder failed: " + str(error))
        target.replace(destination)
    return str(destination)


motion_exports = ("MotionClock", "MotionPlaybackSegment", "MotionExposure", "MotionKeyframe", "MotionVariable", "MotionSignal", "MotionEvent", "MotionExpression",
                  "MotionTrack", "MotionTimeline", "WithMotion", "EvaluateMotion", "SampleMotionSignal",
                  "ExportMotion", "SliderCrank", "CamLift", "FixedJoint", "RevoluteJoint",
                  "PrismaticJoint", "FourBar")
