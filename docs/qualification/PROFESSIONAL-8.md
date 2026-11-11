# Professional Excellence 8.0

## Process editing

Baseline `e8fa8634173ec5bde0b4b397e23e38515f965242`, tree `325900532598fc9591bf9cb416e50b5505920215`.

- **Remove step and reconnect.** A linear edit now takes a node selection and one toolbar action. The baseline required separate deletion and reconnection or retargeting, with the author responsible for preserving attachments. The new edit retains the upstream edge ID, outer ports, compatible caption and metadata, and surrounding geometry. One Undo restores the original node and both edges.
- **Insert across containers.** A step can be placed in the nearest shared parent, or at the root. The existing bounded placement searches around the midpoint in the common coordinate system. It keeps the step clear of other shape bounds and the parent header. The previous automatic placement stopped at sibling endpoints. Manual placement still accepts explicit coordinates.
- Removal refuses branches, loops, pre-existing direct relationships, cross-container relationships, conflicting captions or metadata, and transformations where the four port types differ or are only partly declared. These refusals leave the graph unchanged. Upstream routing and style win deliberately, and a downstream caption carries its offsets when it supplies the sole caption.

[Linear template](../../examples/process-review.json) ? [Grouped template](../../examples/process-delivery.json) ? [Before removal](../images/process-remove-before.png) ? [After removal](../images/process-remove-after.png) ? [Insertion across containers](../images/process-cross-container.png)

## Competitor matrix update

This delta builds on the [Maturity 7.0 matrix](MATURITY-7.md). Competitor entries are scoped to current official instructions and demos. No head-to-head human workflow or visual preference experiment was conducted.

| Product | Documented editing behavior | Scope of comparison |
| --- | --- | --- |
| DiagramEngine | Linear reconnection preserves declared types and compatible metadata, and consumes one undo entry. Shared-parent insertion fits without rearranging existing shapes. | Installed R/Python, actual Chrome and native PowerPoint verification |
| Visio | AutoConnect adds or connects shapes. Connection points glue connectors to shapes. | [Microsoft connector documentation](https://support.microsoft.com/en-us/visio/add-connectors-between-visio-shapes) |
| Lucidchart | Contextual connection creation, endpoint and line customization. | [Lucidchart line documentation](https://help.lucid.co/hc/en-us/articles/16157138194836-Add-and-style-lines-in-Lucidchart) |
| diagrams.net | Directional quick connect, shape drops and keyboard creation. Shape deletion has a separate action for deleting its connections. | [Connector workflows](https://www.drawio.com/docs/manual/connectors/connect-shapes/) ? [Deletion behavior](https://www.drawio.com/docs/reference/shortcuts/shortcut-shift-delete/) |
| SmartDraw | Intelligent Formatting automatically rearranges during insertion and reconnects during deletion in supported diagrams. | [Intelligent Formatting](https://support.smartdraw.com/intelligent-formatting) |

DiagramEngine's verified gain is a bounded, explicit edit with scientific identity and port preservation. SmartDraw's room-making insertion and DiagramEngine's refusal when space runs out are materially different workflows. A broader stencil and template catalog, specialized editing and VSDX interoperability remain gaps.

## Navigation investigation

Chrome reproduced 3.6?3.8 second first navigations on baseline and candidate pages. An instrumented loopback server reported the same delays between request parsing and response headers. These intervals precede JavaScript initialization. Direct binary opens of newly copied 25-, 60-, and 100-object fixtures took 3,324?3,377 ms on the first open. Subsequent opens took 0.06?0.15 ms and reads took under 1 ms. The evidence localizes the measured outlier to first file open on the test host. It does not identify the responsible OS or filesystem component. There is no DiagramEngine cold-start speedup claim.

## Realistic workloads

The timings below report median / maximum in ms across five observations per size. Insert/remove wait for the changed DOM node. Snapshot and reopen use an in-browser native value and exclude disk I/O. The fixture is a styled, typed process with orthogonal connectors. These measurements do not cover compositor completion, competitor speed, or every requested editing operation.

| Objects | Insert | Remove | Snapshot | Reopen |
| ---: | ---: | ---: | ---: | ---: |
| 25 | 7.5 / 10.5 | 4.5 / 7.9 | 0.2 / 0.3 | 3.9 / 5.9 |
| 60 | 9.2 / 15.3 | 5.0 / 6.4 | 0.4 / 0.4 | 4.5 / 5.5 |
| 100 | 12.1 / 18.6 | 7.1 / 8.8 | 0.6 / 0.7 | 5.6 / 8.2 |
| 250 | 17.5 / 27.6 | 10.4 / 12.1 | 1.4 / 1.4 | 8.3 / 14.2 |
| 500 | 30.5 / 46.3 | 16.8 / 23.7 | 2.9 / 3.0 | 13.9 / 20.1 |
| 1000 | 56.9 / 80.3 | 26.1 / 35.7 | 5.3 / 8.0 | 25.1 / 27.9 |

## Qualification and limits

- Installed Python passed 58 unit tests plus the process witness. Installed R agreed on both edits, native code reconstruction and signed zero. Bindings covered 54 R function bodies/formals, 11 Python package files and five paired assets.
- Chrome pointer removal at 1440 px and keyboard removal on an R-generated page at 800 px preserved one mounted editor and exact endpoints through Undo and Redo. Cross-container insertion retained declared types and placed the new step in the shared container. SVG export retained both arrowheads and the original caption. A subsequent refused removal left the revision unchanged.
- Microsoft PowerPoint rendered both bilingual outputs and retained one attached native connector for the linear workflow and two for the grouped workflow after direct text, fill and applicable group edits.
- The installed MCP workflow discovered RemoveStep, rejected an ambiguous numeric ID and accepted the intended string ID, preserving the exact expected graph. The transcript is scripted. Independent agent time, token consumption and human usability remain unmeasured.
- All eight README examples were executed. The templates and images come from installed packages. Browser evidence covers keyboard focus for this workflow, rather than full assistive-technology qualification.

[Measurements and captures](professional-8-measurements.json)

These are qualified process authoring improvements. Comparative usability, wider professional templates and editing flows, mobile touch and screen-reader coverage, and format fidelity remain open. The evidence does not support Product-Ready 10 or a long-term development freeze.
