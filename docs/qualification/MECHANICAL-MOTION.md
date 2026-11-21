# Mechanical motion audit and cutaway

## What caused the slideshow impression

The starting release at `6afed53f` used 158 stable SVG objects and no substituted images. Its 98 expression-driven tracks produced distinct intermediate poses at 2.137 and 2.145 seconds. In the eight-card presentation, an individual piston traveled only 25.67 CSS pixels over a full stroke in the fitted desktop preview. The cards hid the shared crankshaft, wrist pins and valves. Abrupt phase fills were visually prominent, and the published clip contained only eight images at 8 fps.

The transport had a genuine discontinuity. Geometry used RPM multiplied by absolute reference time. Editing 15 to 37 RPM while held at 3.123 s moved the measured piston 10.49 CSS pixels and changed the readout from 281.1° to 693.3°. At 37 RPM the fixed eight-second restart left a 24° crank orientation gap across the boundary.

## Native cutaway

![Chrome-rendered LS1 cutaway at 495 crank degrees](../images/ls1-v8-native-cutaway.png)

The illustrated section planes are spread along the crankshaft axis to expose the parts. The native diagram includes four shared journals, paired connecting rods, moving pistons and wrist pins, valve lift, and changing chamber geometry. Gold highlights the shared crankpins, cyan indicates intake and copper indicates exhaust. The crankshaft, rods, flywheel and pistons can be selected as native parts in the author. The larger cutaway gives the piston sweep room to read on screen. The pictured 1600 × 900 frame is an actual Chrome SVG capture at reference time 5.5 s. SHA-256 `31f9f5c770e2e430fab3d394e16ca3c1f2d4f311012aea8162d7904e6e9d6831`.

Browser preview compiles the native motion tracks once and indexes the affected SVG objects, their descendants and incident connectors. Each scheduled browser frame samples mathematical expressions at the current reference time and updates the affected DOM geometry. Authored SVG elements are retained between poses. Unchanged attributes are skipped. Browser wall time advances the separate reference clock. This retains SVG text, paths, camera controls and native part identity while using the same model for authoring, reader playback and publication. The measured workload supports SVG without an additional Canvas or GPU preview renderer. The MP4 exporter uses Canvas only to rasterize the sampled SVG frames.

## Reproduce

From an installed DiagramEngine environment with headless Chrome and FFmpeg with libx264:

```console
python examples/engine-motion.py motion-engine
python tools/export_engine_motion_demo.py motion-engine/ls1-v8.mp4 --ffmpeg ffmpeg
```

Open `motion-engine/ls1-v8.html`, choose **Motion**, and play in **Inspect 1/40×**. Change RPM in **Simulation parameters** while it plays. The current crank phase remains continuous through the edit. At 1× and 650 RPM, a 60 Hz display samples about 65 crank degrees apart. At 2,400 RPM the step is about 240° at 1× and 6° at 1/40×. Physical RPM and playback rate are displayed separately because rapid motion can alias even with steady drawing intervals.

The film schedules 120 RPM at 1× from 0–5 s, 650 RPM at 1× from 5–9 s, 650 RPM at 1/40× from 9–16 s, and 2,400 RPM at 1/40× from 16–22 s. The same native phase persists across those boundaries. The 1920 × 1080 H.264 export took 123.31 seconds on the qualification machine. The MP4 track and independently decoded chapter frames confirmed exactly 1,320 frames at 60 fps. The 650-to-2,400 RPM transition advanced from 440.9° to 442.5°, consistent with the preceding slow interval. The generated R and Python files reconstruct the complete native diagram and timeline. See the [engine studies](../ENGINE-MOTION-EXAMPLES.md) and [motion contract](../MOTION.md).

Three independently instrumented one-second headless Chrome trials measured 17.69 ms p95 at 800 RPM and 1/40×, 17.59 ms at 650 RPM and 1×, and 17.60 ms at 2,400 RPM and 1/40×. The tests tracked changes on the actual SVG transforms. The frame timings and decoded video are engineering evidence alongside matched visual captures.

## Qualification boundaries

- A separate calculation checks journal orbit, shared pin coincidence, both ends of every rigid rod, both valve lifts and chamber geometry at off-grid times. The example test also rebuilds the cutaway at a second bore, stroke and rod length.
- Responsive reader controls preserve seek, pause, step and view. Browser authoring covers expressions, typed geometry, reference clock edits and Undo/Redo. Native Save/Open holds the authored records and defaults.
- The four-bar study uses reusable joint and linkage operations. The pump, manufacturing inspection, oscillator and OpenTelemetry examples exercise the same scheduler and SVG surface.
- The mechanism is planar rigid-body kinematics with idealized valve events and illustrative gas effects. Dimensions rebuild the authored geometry. RPM and cam timing can change live. The original [Motor Sim 1.0.0 alpha video](https://youtu.be/AgUIoOo41_c) resolved to its title; frame access was unavailable, so a direct visual comparison remains open. Independent human visual acceptance remains open.
