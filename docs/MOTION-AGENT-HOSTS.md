# Inspect and sample native Motion from CLI or MCP

Start with a saved native DiagramEngine page containing Motion. Both hosts use the existing dataset and the public native evaluator. All file paths are relative to the selected workspace. Sampling uses reference seconds, independent of the current browser playback rate.

## Read the timeline before sampling

```text
python -m diagramengine --workspace . inspect-motion scotch-yoke.diagram.json --section signals
python -m diagramengine --workspace . evaluate-motion scotch-yoke.diagram.json --time 0.5 --kind node --target 1
python -m diagramengine --workspace . evaluate-motion scotch-yoke.diagram.json --time 1 --output sample.json
```

`inspect-motion` and `diagram_inspect_motion` return the declared timing, clock setting, and section counts. Request one section at a time. `tracks` lists the typed target, property, driver, and keyframe count. `parameters` shows declared controls and ranges. `signals` shows prepared sample counts and time bounds. `events` lists authored cues. Inspecting metadata leaves expressions unevaluated.

`evaluate-motion` and `diagram_evaluate_motion` sample the exact reference time. Named `parameters` or `signals` override only this request. Use section `changes` for native component values or `events` for reached cues. The resulting parameter and signal values are available in both inline views. A change scope can specify `kind` for all nodes or all edges, or `kind` with `target` for one exact object. Integer `1`, string `"1"` and edge `1` remain distinct. The CLI takes the target as a JSON integer or string. A missing identity receives an explicit refusal.

Each inline page returns `count`, `offset`, `items`, and `nextOffset`. Pass the cursor as `offset` to continue. The default page size is 12 and the maximum is 32. An encoded page of items stays within 16 KiB. With `output`, a new JSON file keeps all matching changes and reached cues. The response contains the identity, time, counts, and relative receipt path. Output paths and inline page controls are separate. Existing files stay intact.

## Exact sample over MCP

```json
{
  "document": "scotch-yoke.diagram.json",
  "time": 0.5,
  "kind": "node",
  "target": "1",
  "parameters": {"radius": 64},
  "signals": {"encoder": 1.0471975511965976}
}
```

The idealized Scotch-yoke fixture in `tests/test_motion_hosts.py` uses revolute and prismatic expressions and supplied encoder samples. With a 64 px crank radius and an encoder angle of π/3, the sliding yoke's x-coordinate is 250 + 64 cos(π/3), or 282 px. A real CLI invocation and the official MCP stdio adapter reproduce the direct `EvaluateMotion` values while preserving the source file. The test also checks paging, a reached cue, typed aliases, out-of-workspace paths, and refusal to overwrite a sample or native input. This fixture prescribes planar geometry. Dynamic forces and contact behavior are outside the sample contract.

Publish the native diagram as HTML to play the same expressions in the browser. [Native Motion authoring and publication](MOTION.md)
