# Time-exposed mechanical publication

At 650 RPM a 60 fps film observes the crank about 65° apart. A point sample keeps the joints crisp, which is useful for inspecting a pose. During playback, the widely separated images can make the path harder to follow. The sampled exposure adds directional blur to fast-moving parts and keeps the nominal-frame readouts sharp by default.

`MotionExposure(shutter=.65, samples=5)` samples five evenly weighted poses across 65% of each output-frame interval. The frame exporter evaluates the same native timeline through clock changes and loops before painting each sample. It composites the geometry in the browser and renders text at the center sample, including a stepped numeric or text change. The render budget counts every sampled pass. Set `hold_cues=True` to keep fill, stroke, and visibility changes at the nominal frame time. This keeps a direction lamp or warning light consistent with the readout through a transition, while geometric transforms continue to integrate across subframes. SVG, PDF and PNG are single selected poses. For precise mechanical inspection, use the native reader's slower transport and frame stepping. The approach uses an application-level global exposure of the native vector scene. [OpenUSD camera shutter sampling](https://openusd.org/22.08/api/usd_geom_page_front.html)

## Reproduce

```console
python examples/engine-motion.py motion-engine
python tools/compare_motion_exposure.py motion-engine/ls1-v8.diagram.json exposure-study --ffmpeg ffmpeg
```

The tool writes two 3-second, 800 × 450, 60 fps clips, plus an aligned side-by-side film. The left is point sampled and the right uses exposure. In the rendered comparison, the shared crankpins and flywheel spread along their paths, the block stays sharp, and the center-sampled cycle and RPM readouts agree. A matched excerpt took 14.33 seconds for the point-sampled render and 62.89 seconds with five subframes plus centered text on the qualification machine.

An installed decoded-frame test verified the moving region expanded while the center-time label stayed legible across a label change. The test also confirmed that the nominal-time color cue survives exposure when held. Transport arithmetic tests straddle a speed-change boundary. R uses the same renderer through `MotionExposure(shutter=.65, samples=5L)` and `ExportMotion`. Full speed remains visually aliased when the frame interval skips a large portion of a revolution.
