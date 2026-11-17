# Preview a slide layout

Open **Align & layers** and select **Preview slide layout**. The preview fits the current and proposed SVGs to the same 1080 × 608 pixel frame. The label estimate comes from the smallest nonempty SVG text and the scale needed to fit the frame. It does not measure contrast, projection distance, or the accessibility of the drawing.

Choose **Apply slide layout** to commit positions, editable connector waypoints, and any necessary caption offsets together. **Keep current layout** leaves the native document unchanged. Keyboard focus starts on **Keep current layout**. Tab moves between the actions and Escape closes the preview. Closing the preview returns focus to its toolbar button. Undo restores the original layout. Export, Save, and Open do not request a reflow.

The preview uses ELK's layered single-edge wrapping with space for native orthogonal routes, followed by DiagramEngine's native route and caption checks. It offers an apply action when the proposed SVG gains at least 8% fitted scale. The scoped operation supports 2–75 ungrouped shapes and up to 150 directed orthogonal connectors. Hidden or locked objects, authored waypoints or caption offsets, and unresolved edge–shape or caption collisions block application. The layout does not guarantee avoidance of connector–connector crossings, and long wrap connectors remain possible.

Run the [native purchase approval example](../examples/slide-process.py) with installed DiagramEngine. The packaged verification driver opens one hidden Electron window at a time and writes evidence outside the source tree.

```powershell
python examples/slide-process.py C:/path/to/evidence/process.json
node studio/verify-slide-layout.cjs C:/path/to/portable C:/path/to/evidence C:/path/to/evidence/process.json
```

Use `--telemetry` with the example to build the analytical pipeline fixture instead of the purchase process.

Check exported figures at the intended display size. The proposed layout may still need editorial changes before presentation.
