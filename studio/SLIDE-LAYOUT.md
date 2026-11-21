# Preview a slide layout

Open **Canvas tools**, expand **Align & layers**, and select **Preview slide layout**. The preview fits the current and proposed SVGs to the selected viewing frame. It defaults to Landscape 16:9 at 1080 × 608. Choose Landscape 16:10 at 1440 × 900 for a taller widescreen composition. Other choices are 4:3, square and portrait. The label estimate comes from the smallest nonempty SVG text and the scale needed to fit the frame. It does not measure contrast, projection distance, or the accessibility of the drawing.

Choose **Apply slide layout** to commit positions, editable connector waypoints, and any necessary caption offsets together. **Keep current layout** leaves the native document unchanged. Keyboard focus starts on **Keep current layout**. Tab moves between the actions and Escape closes the preview. Closing the preview returns focus to its toolbar button. Undo restores the original layout. Export, Save, and Open do not request a reflow. Viewport movement can finish while the preview is open. Apply remains available when only the camera changes. Editing diagram content or opening a document invalidates the preview.

![Actual installed publication preview with explicitly enlarged typography](../docs/images/publication-typography-80.png)

### Enlarge text in the proposal

After explicitly enabling **Reflow contents and rebuild routes**, choose **Proposal text sizes** to preserve authored sizes or raise smaller node and connection-caption fonts to 20, 24, 28 or 32 native pixels. Larger fonts are never reduced. The proposal reuses native label fitting, reserves group-heading space and lays out the resulting geometry. Label strings, supplied data, identities, existing named ports and unrelated styles remain intact. Disabling reflow resets the text-size option to **Keep authored text sizes**.

Explicit reflow can try alternate attachment sides on connections with displaced captions. It reroutes each proposal and checks caption clearances, per-caption distance, fitted scale, crossings and shared channels before keeping a change. The search considers at most three connections and four side pairs per connection. It keeps existing named attachments and excludes connections with authored bends or caption offsets from the attachment search. Accepted alternatives add ordinary editable midpoint ports. Those ports are part of the saved diagram after **Apply slide layout** and are removed when the layout edit is undone.

The requested size is a native font size, not a guarantee of that many pixels when a figure is fitted to a slide. Read the actual fitted estimate and inspect the preview. Named port-label typography retains its existing rendering. A fixed container that cannot safely fit larger labels may refuse; resize it explicitly or use overview/detail pages. Nothing is applied until **Apply slide layout**, and Undo restores the original typography and geometry together. Ordinary exports never enlarge text.

The protected preview first tries packing independent sections without changing internal geometry or caption offsets. Connections keep their endpoints in the same section, including ungrouped shapes, and absolute waypoints move with their section. A protected packing must improve the fitted scale and keep the same rendered internal paths. Otherwise, the preview uses ELK's layered wrapping for ungrouped diagrams or arranges whole top-level objects for grouped diagrams. Nested objects retain their local coordinates and styles. An authored route between top-level objects keeps them together. The grouped layout is refused if a preserved path would change shape or when all top-level objects must move together.

The preview supports 2–75 shapes and up to 150 orthogonal connectors. Explicit reflow can rebuild straight imported BPMN paths as orthogonal connectors with the same named ports and relationships. The preview checks default external BPMN captions against symbols, group headings, connector paths and other captions. Explicit BPMN caption bounds and native timer fallback labels still require a preserved layout. A dense diagram or larger text size can refuse when clearance cannot be verified. Group headings use their configured font sizes in the editor and SVG. All layers must be visible and unlocked. Automatic routes between groups are checked against shapes, and their captions can move to avoid overlaps. Protected packing requires at least 8% fitted-scale improvement. Explicit reflow can show similar or smaller fitted text and leaves the decision to the reviewer. Long wrap connectors and connector–connector crossings remain possible.

Run the [native purchase approval example](../examples/slide-process.py) with installed DiagramEngine. The packaged verification driver opens one hidden Electron window at a time and writes evidence outside the source tree.

```powershell
python examples/slide-process.py C:/path/to/evidence/process.json
node studio/verify-slide-layout.cjs C:/path/to/portable C:/path/to/evidence C:/path/to/evidence/process.json
```

Pass `--telemetry` for the flat pipeline or `--grouped` for the nested telemetry handoff with an authored internal route. Use `--authored-handoff` for a larger fixture whose manual connector joins two groups.

Use `--independent` and set `DIAGRAMENGINE_SLIDE_INDEPENDENT=1` for the protected packing case. Its two workflows keep their internal geometry, with a fitted minimum label size of 15.2 px versus 2.7 px in the original 1080 × 608 preview.

When the figure is still too dense, use the [overview and detail example](../examples/overview-detail-publication.py). It builds one overview page, one native detail page per declared top-level group, and the unchanged original as the appendix. Each detail moves its group to the page origin and translates any internal waypoints by the same amount. Child geometry, connector identities and caption offsets stay intact. The overview represents a cross-group connection by linking the two groups; its route is separate from the original route. The resulting native document opens in either language and exports as editable widescreen PowerPoint. R uses the existing Python slide bridge for a multi-page deck; set `DIAGRAMENGINE_PYTHON` to the interpreter with the DiagramEngine slides dependencies.

```powershell
python examples/slide-process.py C:/path/to/evidence/source.json --authored-handoff
python examples/overview-detail-publication.py C:/path/to/evidence/source.json C:/path/to/evidence/telemetry
```

Use the example on diagrams with two to eight declared top-level groups, two to eight independent ungrouped workflows, or one connected ungrouped diagram with 9–75 shapes and up to 300 connections. Connected sections are chosen with a deterministic spatial split that favors better fitted size and fewer cut relationships. The overview bundles links between sections and carries the individual source edge IDs in native metadata. The detail pages preserve section-relative positions and authored waypoints. The original appendix contains every connection and all source data. It produces JSON, PowerPoint, and an HTML reader. Review the slides at the intended display size before publication.

## Complete an ordinary publication workflow

Create and revise the graph, preview the slide layout, then choose a font size explicitly in **Edit selection**. Select the top-level nodes with Ctrl/Cmd+A while the canvas has focus. Open **Edit selection**, enter **font_size**, and apply the checked field. Other fields retain their authored values. A finishing viewport movement can no longer invalidate this bulk edit. Source changes after staging still require reloading the selection.

The maintained three-domain workflow uses the existing controls to create nine nodes and eight directed connections, revise a label, apply the proposed layout, set the selected font size to twenty, save, reopen in a new process and export JSON/SVG. Its minimum fitted label is 18.52 pixels at 1080 ? 608. Long return paths remain possible.

```powershell
node studio/verify-common-workflows.cjs PORTABLE EVIDENCE purchase
node studio/verify-common-workflows.cjs PORTABLE EVIDENCE pipeline
node studio/verify-common-workflows.cjs PORTABLE EVIDENCE architecture
```

See the [authoring and Office continuation](../docs/qualification/AUTHORING-OFFICE-CONTINUATION.md) for the comparison scope and remaining qualification boundaries.
