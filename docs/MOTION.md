# Native motion

Add a timeline to an editable DiagramEngine page. **Edit motion** attaches keyframes or expressions to selected native objects. **Timeline cues** lets you set a cue's label and time in the editor and jump to it during playback. **Motion** opens the same playback controls in Diagram Studio and standalone HTML. Readers start paused and offer frame stepping, a time slider, playback speed, and any declared simulation parameters. The latest reached cue updates in the status region as the diagram plays or seeks. Animated node labels and connector captions use the same wrapping as static SVG. Size a node to fit its longest animated label. **Fit frame** fits the current pose. Drag or pinch on a touch screen, or use Ctrl/Command plus the wheel to zoom around the pointer. In the focused preview, the arrow keys pan, + and − zoom, Home resets the view, and Space plays or pauses. Playback leaves the authored camera and contents intact.

Motion is a first-party extension in this repository. The document and its editing transaction stay in Core. Motion owns temporal data and browser controls, and it drives Core geometry, routes and SVG. [Extension boundary and embedding](qualification/MOTION-EXTENSION.md)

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

Once the browser's **Motion** preview is open, a host can call `UpdateMotionInputs({parameters: {rpm: 800}, signals: {pressure: 2.1}})` to apply measured values without seeking or pausing. Supply only names declared on that timeline. Omitted names keep their overrides. A named null returns that input to its authored default or prepared sample, and a null `parameters` or `signals` record clears all overrides of that kind. Each update validates the complete resulting pose before applying it and returns its sampled receipt. An invalid update leaves playback and the previously accepted values intact. `SeekMotion` explicitly pauses at a reference time and replaces its overrides. Closing the preview discards live overrides.

Bind a `MotionClock("rpm", reference=15)` to a declared nonnegative `MotionVariable` when that parameter controls the rate of a mechanism. Author its geometry in reference seconds. At the reference value one elapsed second advances the timeline by one second at 1× playback. Live changes affect future elapsed intervals and preserve the current pose. Seek and frame stepping always use reference time. A repeating timeline should cover a full authored cycle, including its slowest periodic mechanism. **Inspect 1/40×**, **Slow 1/10×**, and **Real time 1×** expose the difference between physical RPM and presentation speed. At real-time high RPM, a 60 Hz display can show very different orientations in consecutive images. Use slow motion to inspect joints.

Expression operations are `time`, `parameter`, `signal`, `event`, `add`, `sub`, `mul`, `div`, `neg`, `sin`, `cos`, `sqrt`, `atan2`, `abs`, `floor`, `min`, `max`, `mod`, `lt`, `lte`, and `if`.

Node tracks cover position, width, height, rotation, scale, opacity, fill, stroke, text, numeric readout, visibility, and polygon vertices. Edge tracks cover opacity, stroke, text, numeric readout, visibility, and explicit waypoints. Text and Boolean keyframes use step interpolation. Geometry arrays require matching point counts for linear interpolation. Use the `points` expression with alternating X and Y expressions to generate up to 32 continuous point pairs. Polygons need at least three vertices. Polygon coordinates must stay normalized to the shape's width and height and enclose a nonzero area at each sampled time. A numeric readout can specify a prefix, suffix, and decimal count. The timeline preserves its finite numeric values and typed identities through native Save/Open and generated R/Python code. Removing a tracked object through ordinary visual Delete also removes its tracks, in the same undoable edit.

## Compose mechanical joints

The joint constructors return native scalar expressions. Each argument can be a literal or another expression.

| Constructor | Constraint |
| --- | --- |
| `FixedJoint` | A rigid local offset and orientation follow the supplied parent origin and angle. Compose these expressions for an articulated hierarchy. |
| `RevoluteJoint` | A fixed-length local offset rotates about a declared pivot. |
| `PrismaticJoint` | A signed displacement extends along a declared axis through a fixed anchor. |
| `SliderCrank` | An idealized rigid connecting rod joins the crank pin and piston on a fixed axis. |
| `FourBar` | Two fixed pivots and three moving links obey their supplied lengths. Select the open or crossed circle intersection explicitly. |
| `CamLift` | A periodic follower lift follows the declared opening interval and peak lift. |

The three joint constructors expose `x`, `y`, or `rotation`. `FourBar` exposes `crank_pin_x`, `crank_pin_y`, `rocker_pin_x`, `rocker_pin_y`, `coupler_angle`, or `rocker_angle`. Its fixed pivots are at (0, 0) and (ground length, 0). The open assembly uses the left-hand normal to the vector from the crank pin to the rocker's fixed pivot. The crossed assembly uses the opposite normal. Both branches meet at a tangent. Coincident centers or an infeasible set of link lengths at the sampled angle refuse with a motion error. The constructors solve prescribed planar kinematics. Loads, contacts, and joint dynamics are outside their scope.

All mechanism inputs and angular results use radians and all distances for a given linkage use the same units. A node's rotation track takes degrees about its current box center. Convert a joint position into the node's top-left coordinates and a joint angle into degrees when wiring a motion track. Positions are absolute in the parent coordinate frame, with positive Y down on screen. Uniform scale and rotation propagate through nested groups. Named connector sites follow their geometry. Animated orthogonal paths use Core's bounded obstacle-aware routing with the currently posed geometry. Authored waypoints retain precedence. Dense or impassable frames can need an explicit route. [Motion-routing qualification](qualification/MOTION-ROUTING.md)

## Publish and reuse

- **Native project or JSON** keeps the authored diagram, original editable objects, and its full timeline.
- **Standalone HTML** keeps interactive playback. Author mode also includes timeline editing. Use the existing `Export` operation.
- **SVG, PNG, or PDF** can publish any sampled pose through `ExportMotion`. In the motion player, **Download SVG frame** captures the reviewed pose and view directly. SVG and PDF retain vector geometry and text where the underlying objects are vector. Standard exports of the authored diagram use its static geometry.
- **MP4** samples a reference range or a list of `MotionPlaybackSegment(seconds, rate, parameters)` intervals through `ExportMotion`. Intervals carry the phase forward through rate and parameter changes. The supported limit is 1,440 frames and 2.8 gigapixels with optional FFmpeg and libx264. Optional `MotionExposure(shutter=.65, samples=5)` combines sampled poses for high-speed footage. The render budget includes all subframes. Video and static frames carry no editable motion controls. [Exposure comparison](qualification/MOTION-EXPOSURE.md)
- **PowerPoint** keeps editable static nodes and supported attached connectors through the standard export. Timeline playback stays in the native document and HTML reader.

Frame and video exports need the installed Python preview environment and a configured headless browser. R uses the same exporter through `DIAGRAMENGINE_PYTHON`. An animated native PDF or PowerPoint playback format is outside the supported contract.

Native timeline inspection and reference-time sampling are also available through the CLI and official MCP adapter. [Motion agent hosts](MOTION-AGENT-HOSTS.md)

## Engineering examples

[Mechanical motion audit, rendered V8 cutaway and reproducible film](qualification/MECHANICAL-MOTION.md)

- [Rack-and-pinion drive with retained host inputs](qualification/LIVE-MOTION-INPUTS.md) uses supplied encoder and torque readings to move an editable mechanism.
- [Single-cylinder and LS1 V8 studies](ENGINE-MOTION-EXAMPLES.md) use independently verified rigid slider-crank geometry and four-stroke phases. Gas and valve effects illustrate timing.
- [Four-bar linkage](../examples/four-bar-motion.py) follows the published dimensions from the University of Almería. It accepts a prepared encoder series or a live encoder observation and preserves native links and joints. [Independent geometry and browser verifier](../tools/verify_four_bar_motion.py)
- [Pump transfer with prepared telemetry](../examples/pump-transfer-motion.py) uses supplied illustrative readings, native flow connectors, and inspectable cues to show a lead-to-reserve handover.
- [OpenTelemetry pipeline replay](../examples/otel-pipeline-motion.py) animates a trace batch through a public collector topology using synthetic span counters and explicit events.
- [Damped oscillator](../examples/damped-oscillator-motion.py) plays an independently checked spring response. [Numeric and rendered verification](../tools/verify_damped_motion.py)
- [Inspection cell](../examples/inspection-cell-motion.py) follows two prepared part measurements through an acceptance or review branch.
