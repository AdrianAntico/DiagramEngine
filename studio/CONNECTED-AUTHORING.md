# Add connected shapes in Diagram Studio

Select one source shape and choose the desired **New shape** in the toolbar. Choose **Add connected shape**. Studio places the new shape in the source's container and connects it in one edit. The new shape is selected. Undo or redo applies to the shape and connector together.

To name the shape before adding it, focus the selected source and press **Shift+Enter**, or choose **Add named connected shape** from its context menu. Type the name, then press **Ctrl/Cmd+Enter**. The named shape and connector are committed together. Cancelling leaves the diagram unchanged.

- For a source without named ports, placement follows the diagram direction in LayoutParams.
- For a source with a single output, Studio uses that output. If the source has multiple outputs, choose one explicitly. A named output determines the side. The new shape receives an input on the opposite side with the same declared value type.
- Both new records belong to the active, visible, unlocked layer. Siblings in the same container are considered for clearance, even when hidden. Studio keeps authored positions and the existing group size.
- When an output is at capacity, the lane has no usable space, or the proposed connector violates the native contract, the edit refuses without adding either record. Choose another output, or resize the group explicitly.
- Layers and Find label untitled connections by their endpoints. Find still accepts the exact connection ID, which remains visible in the result details.
- If the new shape's center falls outside the canvas, Studio brings it into view. Find and layer object navigation now limit automatic zoom to the current scale or 1×, whichever is greater, within the document's limits. Fit remains available for the full drawing.

## Comparable workflows

| Application | Documented adjacent authoring | Evidence |
| --- | --- | --- |
| Visio | AutoConnect lets an author choose a direction and a shape from its Quick Shapes menu. | [Microsoft documentation](https://support.microsoft.com/en-us/visio/visio/add-and-connect-shapes-in-visio) |
| diagrams.net | Directional handles and keyboard shortcuts clone and connect shapes. It also supports dropping shapes onto connectors. | [diagrams.net documentation](https://www.drawio.com/docs/manual/connectors/connect-shapes/) |
| Lucidchart | A line endpoint can open a shape menu, with a preview and options for occupied space. | [Lucidchart documentation](https://help.lucid.co/hc/en-us/articles/16157138194836-Add-and-style-lines-in-Lucidchart) |
| yEd | Editing uses palette placement and direct edge gestures. | [yEd Edit Mode documentation](https://yed.yworks.com/support/manual/edit_mode.html) |
| Diagram Studio | One visible command adds the chosen shape and an orthogonal connection. It preserves typed endpoints, capacity constraints, group coordinates and explicit layer membership. | Packaged Windows Electron actions and installed R/Python reconstruction. |

The vendor rows describe documented features. Competitors were not timed or operated for this check. This iteration does not verify equivalent human task speed, perceived quality, or competitor export fidelity.

## Reproduce the checks

Use the packaged Windows Studio and set `DIAGRAMENGINE_PLAYWRIGHT` to an installed Playwright module. Keep the evidence folder outside the repository. Each desktop driver opens one hidden window.

- `node studio/verify-connected.cjs PORTABLE EVIDENCE` measures the existing Add node and Add connection sequence and the new combined command. It checks named-port attachment, position, refusal, layer membership, undo, redo, and native project save and reopen.
- `node --test studio/connected-shape.test.mjs` exercises all four layout directions, hidden sibling avoidance, typed output and input, native metadata values, and refusal.
- `node studio/verify-navigation.cjs PORTABLE EVIDENCE 168` builds an illustrative fixture with 168 groups, 2,016 service shapes, and 3,695 attached connectors. It checks search and focus, canvas zoom, exact targeted edit retention, and hiding a layer. The twelve warm Find samples use a nearest-rank summary. The heap values describe JavaScript used heap before and after this run. They do not measure process RSS or prove leak behavior.

A programmatic handoff can start with this intent. “Create a Telemetry producer with one numeric identity, a named east output of type telemetry, and a distinct string-identified reserve. Keep reserve hidden, and attach a new editable database on the Links layer without moving existing objects.” Use public `Diagram`, `Node`, `NodeParams`, `Port`, and `Save` for the input, then use the connected-shape command in Studio. `Open` and `Code` reconstruct the result in R and Python with the same typed identity, declared attachment and exact supplied values.

## Qualification boundaries

Packaged pointer and keyboard operation can verify ordering, focus, persistence, and accessibility of controls. It cannot replace unaided authoring and screen-reader assessment. Structural PowerPoint inspection verifies native objects and endpoint references. Editing the slide in Microsoft PowerPoint and rechecking its connectors is a separate acceptance task. See [Professional workspace](PROFESSIONAL-WORKSPACE.md) for the wider workspace and interoperability matrix.
