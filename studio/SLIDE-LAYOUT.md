# Preview a slide layout

Open **Align & layers** and select **Preview slide layout**. The preview fits the current and proposed SVGs to the same 1080 × 608 pixel frame. The label estimate comes from the smallest nonempty SVG text and the scale needed to fit the frame. It does not measure contrast, projection distance, or the accessibility of the drawing.

Choose **Apply slide layout** to commit positions, editable connector waypoints, and any necessary caption offsets together. **Keep current layout** leaves the native document unchanged. Keyboard focus starts on **Keep current layout**. Tab moves between the actions and Escape closes the preview. Closing the preview returns focus to its toolbar button. Undo restores the original layout. Export, Save, and Open do not request a reflow.

The preview uses ELK's layered wrapping for ungrouped diagrams. For grouped diagrams, it arranges whole top-level objects in reading order. Nested objects retain their local coordinates and styles. An authored route between top-level objects keeps them together, and its absolute waypoints move by the same amount as the endpoints. A layout is refused if a preserved path would change shape or when all top-level objects must move together.

The preview supports 2–75 shapes and up to 150 directed orthogonal connectors. External BPMN labels are outside the checked routing footprint, so their diagrams are kept as authored. Group headings use their configured font sizes in the editor and SVG. All layers must be visible and unlocked. Automatic routes between groups are checked against shapes, and their captions can move to avoid overlaps. The Apply action requires at least 8% fitted-scale improvement. Long wrap connectors and connector–connector crossings remain possible.

Run the [native purchase approval example](../examples/slide-process.py) with installed DiagramEngine. The packaged verification driver opens one hidden Electron window at a time and writes evidence outside the source tree.

```powershell
python examples/slide-process.py C:/path/to/evidence/process.json
node studio/verify-slide-layout.cjs C:/path/to/portable C:/path/to/evidence C:/path/to/evidence/process.json
```

Pass `--telemetry` for the flat pipeline or `--grouped` for the nested telemetry handoff with an authored internal route. Use `--authored-handoff` for a larger fixture whose manual connector joins two groups.

Check exported figures at the intended display size. The proposed layout may still need editorial changes before presentation.
