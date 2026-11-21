# Native motion

Add a timeline to an editable DiagramEngine page. **Edit motion** attaches keyframes or expressions to selected native objects. **Timeline cues** lets you set a cue's label and time in the editor and jump to it during playback. **Motion** opens the same playback controls in Diagram Studio and standalone HTML. Readers start paused and offer frame stepping, a time slider, playback speed, and any declared simulation parameters. **Fit frame** fits the current pose. Use the zoom buttons and drag the preview or focus the animated diagram and pan with the arrow keys. Playback leaves the authored camera and contents intact.

## Create a moving diagram

The Python program moves a valve over two seconds and reads its position at half a second.

```python
from diagramengine import (Diagram, EvaluateMotion, Export, MotionKeyframe,
                           MotionTimeline, MotionTrack, Node, WithMotion)

diagram = Diagram([Node("valve", "Valve")])
slide = MotionTrack("node", "valve", "x", [MotionKeyframe(0, 0), MotionKeyframe(2, 300)])
diagram = WithMotion(diagram, MotionTimeline(2, tracks=[slide]))
assert EvaluateMotion(diagram, .5)["changes"][0]["value"] == 75
Export(diagram, "valve.html", mode="reader")
```

The same records and evaluator are available in R.

```r
library(DiagramEngine)

diagram <- Diagram(list(Node("valve", "Valve")))
slide <- MotionTrack("node", "valve", "x",
                     list(MotionKeyframe(0, 0), MotionKeyframe(2, 300)))
diagram <- WithMotion(diagram, MotionTimeline(2, tracks = list(slide)))
stopifnot(EvaluateMotion(diagram, .5)$changes[[1]]$value == 75)
Export(diagram, "valve.html", mode = "reader")
```

## Drive it with data

Use a named `MotionVariable` for a bounded control, `MotionSignal` for prepared numeric samples, and `MotionExpression` for explicit mathematics. `SampleMotionSignal` evaluates a caller's R or Python function at supplied timestamps and saves only the samples. `EvaluateMotion` accepts observable live values through its named `signals` input. An HTML host with the preview open can pass the same values to `SeekMotion(time, parameters, signals)`. The calls return sampled values, typed target changes, and named cues reached at that timestamp. Use `MotionExpression("event", "ready")` as a Boolean condition that becomes true when the named cue is reached. Cues carry data and can drive a track through this condition.

Parameter overrides apply to the preview. Set a new default in **Edit motion** to persist it.

Expression operations are `time`, `parameter`, `signal`, `event`, `add`, `sub`, `mul`, `div`, `neg`, `sin`, `cos`, `sqrt`, `atan2`, `abs`, `floor`, `min`, `max`, `mod`, `lt`, `lte`, and `if`. `SliderCrank` provides named rigid mechanism channels in consistent length units. `CamLift` provides a periodic smooth lift with a declared opening and peak. Trigonometry and mechanism inputs use radians. A rotation track consumes degrees about the shape's current box center. Positions are absolute within the parent coordinate system, with positive Y down. Uniform scale and rotation propagate through nested groups. Named connector sites follow their source geometry. Animated orthogonal paths use a bounded local route, so rerouting around arbitrary moving obstacles can still need a manually authored waypoint track.

Node tracks cover position, width, height, rotation, scale, opacity, fill, stroke, text, numeric readout, visibility, and polygon vertices. Edge tracks cover opacity, stroke, text, numeric readout, visibility, and explicit waypoints. Text and Boolean keyframes use step interpolation. Geometry arrays require matching point counts for linear interpolation. A numeric readout can specify a prefix, suffix, and decimal count. The timeline preserves its finite numeric values and typed identities through native Save/Open and generated R/Python code. Removing a tracked object through ordinary visual Delete also removes its tracks, in the same undoable edit.

## Publish and reuse

- **Native project or JSON** keeps the authored diagram, original editable objects, and its full timeline.
- **Standalone HTML** keeps interactive playback. Author mode also includes timeline editing. Use the existing `Export` operation.
- **SVG, PNG, or PDF** can publish any sampled pose through `ExportMotion`. In the motion player, **Download SVG frame** captures the reviewed pose and view directly. SVG and PDF retain vector geometry and text where the underlying objects are vector. Standard exports of the authored diagram use its static geometry.
- **MP4** samples a specified time range and rate through `ExportMotion`. It uses optional FFmpeg with libx264 and supports at most 480 frames and 180 megapixels per export. Use a short range for a small evidence clip. Video and static frames carry no editable motion controls.
- **PowerPoint** keeps editable static nodes and supported attached connectors through the standard export. Timeline playback stays in the native document and HTML reader.

Frame and video exports need the installed Python preview environment and a configured headless browser. R uses the same exporter through `DIAGRAMENGINE_PYTHON`. An animated native PDF or PowerPoint playback format is outside the supported contract.

## Engineering examples

[Rendered V8 and reproducible qualification](qualification/NATIVE-MOTION-AND-VISUAL-ENGINEERING.md)

- [Single-cylinder and LS1 V8 studies](ENGINE-MOTION-EXAMPLES.md) use independently verified rigid slider-crank geometry and four-stroke phases. Gas and valve effects illustrate timing.
- [Four-bar linkage](../examples/four-bar-motion.py) follows the published dimensions from the University of Almería. It accepts a prepared encoder series or a live encoder observation and preserves native links and joints. [Independent geometry and browser verifier](../tools/verify_four_bar_motion.py)
- [Pump transfer with prepared telemetry](../examples/pump-transfer-motion.py) uses supplied illustrative readings, native flow connectors, and inspectable cues to show a lead-to-reserve handover.
- [OpenTelemetry pipeline replay](../examples/otel-pipeline-motion.py) animates a trace batch through a public collector topology using synthetic span counters and explicit events.
- [Damped oscillator](../examples/damped-oscillator-motion.py) plays an independently checked spring response. [Numeric and rendered verification](../tools/verify_damped_motion.py)
- [Inspection cell](../examples/inspection-cell-motion.py) follows two prepared part measurements through an acceptance or review branch.
