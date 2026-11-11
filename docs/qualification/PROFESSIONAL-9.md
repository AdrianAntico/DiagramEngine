# Professional Excellence 9.0

Baseline `65ec936aa99b37f525ce9b084fb3899963cf1059`, tree `0990b5283f918c55252a8df75ca119f69166ff0e`.

## Authoring workflows

**Insert step and make room** is an explicit choice on a selected connector and in its keyboard context menu. It uses the endpoint centerline to identify a row or column. It reserves a gap and moves the downstream run until existing slack absorbs the insertion. The source and unrelated nodes remain fixed. The operation refuses to move through a fixed obstacle or container boundary, or move a branch, shared node, cross-container transition or off-axis shape. It retains the original connector identity and declared metadata upstream. The renderer reroutes from the retained endpoints and ports. Ordinary Insert step still places without shifting existing nodes.

**Change shape** is available beside Edit label for one selected basic node. It changes the native shape field among rectangle, roundrect, ellipse and diamond. Bounds, content, styles, typed node IDs, named ports and edge records are retained. Specialized semantic nodes, images and groups are outside the quick command. Both workflows use the existing validated model and browser history.

The installed 8.0 baseline used the inspector to move three shapes, selected the connection, inserted a step, and corrected its grid-snapped perpendicular coordinate. The installed 9.0 workflow used connector selection and the new action. Both reached the same node coordinates. One scripted Chrome run recorded **14 vs 2 actions** and **445 vs 79 ms wall time**. These are automation timings for one matched fixture, with one field fill counted as one action. No independent human timing inference follows from this run.

[Editable template](../../examples/process-crowded.json) ? [Before](../images/process-room-before.png) ? [After](../images/process-room-after.png) ? [Replacement](../images/process-shape-replaced.png)

## Competitive comparison

The [8.0 matrix](PROFESSIONAL-8.md) provides broader context. Official documentation establishes the competitor workflows below. The measured comparison in this milestone is between installed DiagramEngine builds.

| Product | Relevant capability and workflow |
| --- | --- |
| DiagramEngine | Explicit room-making on an aligned typed process. Branch and obstruction refusals protect authored geometry. Change shape is adjacent to label editing. |
| SmartDraw | Intelligent Formatting provides automatic room-making when inserting in supported diagrams. It also supports rearrangement and deletion healing. [Documentation](https://support.smartdraw.com/intelligent-formatting) |
| Lucidchart | Select a basic or flowchart shape, then use Change Shape on the contextual bar or property panel. [Documentation](https://help.lucid.co/hc/en-us/articles/16390096079764-Add-and-customize-shapes-in-Lucidchart) |
| Visio | AutoConnect adds and connects shapes. Static and dynamic glue govern connector attachment. Change Shape also applies to compatible connector stencils. [Documentation](https://support.microsoft.com/en-us/visio/add-connectors-between-visio-shapes) |
| diagrams.net | Existing connectors and shapes have quick connection workflows. Multi-object moves support manual rearrangement. [Connector workflows](https://www.drawio.com/docs/manual/connectors/connect-shapes/) ? [Move selected shapes](https://www.drawio.com/docs/reference/shortcuts/move-selected-remote-shapes/) |

DiagramEngine reuses the existing graph validator, snap grid, connector routing and React Flow editor. A general layout pass could move or rerank the surrounding graph. The narrow operation applies only one-axis translations within the chosen process. It does not attempt generic branch reflow or infer process semantics.

## Realistic browser performance

Eight repeated insert/replace/Undo cycles per object count in actual Chrome, after mounting the fixture. Each edit was timed through DOM observation. Values are median / nearest-rank p95 / maximum in milliseconds. With eight observations, nearest-rank p95 equals the maximum. These measurements exclude compositor confirmation and file startup. The fixture includes a grouped, crowded process, typed connectors, and separate background rows. No competitor timing, sustained memory result or overall workflow superiority is claimed.

| Objects | Insert and make room | Replace shape |
| ---: | ---: | ---: |
| 25 | 4.3 / 9.8 / 9.8 | 2.0 / 3.3 / 3.3 |
| 60 | 4.9 / 10.0 / 10.0 | 3.6 / 5.8 / 5.8 |
| 100 | 6.3 / 11.2 / 11.2 | 3.6 / 4.8 / 4.8 |
| 250 | 10.1 / 16.8 / 16.8 | 6.4 / 9.0 / 9.0 |
| 500 | 17.8 / 27.6 / 27.6 | 11.4 / 14.7 / 14.7 |
| 1000 | 29.8 / 44.8 / 44.8 | 22.7 / 26.8 / 26.8 |

## Verification and limitations

- Installed R and Python agreed on the room-making and shape replacement outputs. The affected typed IDs and connections, exact signed zero and adjacent binary64 values, native Save/Open and generated-code reconstruction were verified. The original insertion, reconnection and cross-container witnesses also passed.
- Chrome verified pointer authoring at 1440 px and keyboard authoring on an R-generated page at 900 px, including exact insertion Undo/Redo and SVG with five connector arrowheads and a diamond. The phone-width reader check exercised authoring refusal and graph preservation. This was browser emulation, with no touch-device or screen-reader qualification.
- Both installed PowerPoint exports retained five attached native connectors after direct text, fill and group edits in Microsoft PowerPoint.
- MCP stdio discovered the new option, inserted the step, and changed the shape in three calls with exact graph equality. This was a scripted workflow. Independent agent success rates, token usage and comparative human usability remain unmeasured.
- The template and captures were generated by installed packages. All eight README programs ran successfully. Source/wheel/installed bindings covered 11 Python files, 55 R function bodies/formals and five shared assets.

[Raw timing, browser and export evidence](professional-9-measurements.json)

The two new editing workflows are qualified within their tested scope. General process reordering, branch and lane reflow, broader stencil and template coverage, VSDX interoperability, comparative human and agent trials, touch and screen-reader qualification, and wider performance coverage remain open. The evidence does not support Product-Ready 10 or a 12?24-month freeze.
