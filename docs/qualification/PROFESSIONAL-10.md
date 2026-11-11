# Professional Excellence 10.0

Baseline `ac94f1727f0d9235e9f2688c279ce432cd27adf6`, tree `4af828c6ef8895f6ae3ba4673534e20f1b58df1b`.

## Delivered capability families

1. **Process reordering.** Select an interior step and choose Move step earlier or Move step later. The command swaps the coordinates and roles of adjacent steps on an aligned path. An affected connector keeps its identity and line style in its sequence slot. Typed nodes retain their own named ports and metadata. The operation refuses branching, misaligned geometry, type-changing paths, or authored captions, offsets, or metadata on the three connections it would rewire. Undo restores both the coordinates and the prior relationships. The inspected baseline had separate inspector edits for position and connection endpoints. The candidate took one selection and one command in the pointer workflow. No matched baseline wall-time result is claimed for this edit.
2. **Document and database stencils.** The node schema, palette icons, browser renderer, and SVG export share the standard shape geometry. PowerPoint exports editable presets with attached connectors. The supported draw.io document and cylinder shape mappings pass an exact native companion round trip and a separate literal import witness. Literal import retains supported shapes and topology, while the native companion carries exact native types and values.
3. **Editable starters.** Approval, prepared-data pipeline, and grouped experiment templates are available through the empty-canvas chooser and the public R/Python and MCP operations. Loading keeps the mounted identity and is undoable. The chooser refuses to replace an existing diagram. The host constructor supports a title, theme, and typed diagram ID. Templates use ordinary shapes, edges, groups and existing native persistence.

[Before reordering](../images/process-reorder-before.png) ? [After reordering](../images/process-reorder-after.png) ? [Pipeline](../images/template-pipeline.png) ? [Approval](../images/template-approval.png) ? [Grouped experiment](../images/template-experiment.png) ? [Phone reader](../images/template-pipeline-phone.png)

## Competitive comparison

The [8.0](PROFESSIONAL-8.md) and [9.0](PROFESSIONAL-9.md) reports cover the preceding capability comparisons. The entries here are based on official instructions and available demonstrations. The installed and timed workflows in this campaign are DiagramEngine workflows.

| Product | Relevant competitive capability |
| --- | --- |
| DiagramEngine | Typed linear swap in place, standard document and database stencils, and three editable starters across host and browser interfaces. Existing room-making and reconnection remain available. |
| Visio | Basic Flowchart template opens a stencil with common process, decision and document symbols. AutoConnect and Align & Space support construction and cleanup. [Microsoft documentation](https://support.microsoft.com/en-us/visio/create-a-basic-flowchart-in-visio) |
| Lucidchart | Canvas controls for adding and replacing basic and flowchart shapes, including contextual styling. [Lucid documentation](https://help.lucid.co/hc/en-us/articles/16390096079764-Add-and-customize-shapes-in-Lucidchart) |
| SmartDraw | Intelligent Formatting can move, realign, and reconnect shapes in supported automatic diagrams. Moving within an automatic org chart can involve disconnecting and attaching at the desired position. [Automatic formatting](https://support.smartdraw.com/intelligent-formatting) ? [Moving objects](https://support.smartdraw.com/move-an-object-in-the-workspace) |
| diagrams.net | Built-in templates, text-based generators and custom shapes. Its connector and position controls support manual editing beyond the bounded native swap tested here. [Templates](https://www.drawio.com/docs/manual/insert/insert-template/) ? [Custom shapes](https://www.drawio.com/docs/tutorials/custom-shapes/) |

The new operations use the existing model validator, native node and edge records, React Flow editor, history and rendering infrastructure. Reordering changes two existing coordinate records and three connector records instead of invoking global arrangement. Templates produce the same native diagram as the host API. There is no template-specific renderer or persistence format.

## Realistic performance

Eight reorder/Undo cycles per size on the same installed Chrome runtime. Values are median / nearest-rank p95 / maximum in milliseconds, through observed node-position change in the DOM. At eight samples p95 equals the maximum. Fixtures combine the same grouped typed process with increasing unrelated styled process rows. No compositor, memory, or competitor timing claim follows from this benchmark.

| Objects | Reorder | Undo |
| ---: | ---: | ---: |
| 25 | 4.6 / 7.3 / 7.3 | 11.3 / 12.3 / 12.3 |
| 60 | 5.1 / 8.4 / 8.4 | 8.5 / 11.7 / 11.7 |
| 100 | 5.9 / 9.7 / 9.7 | 7.9 / 10.3 / 10.3 |
| 250 | 10.1 / 14.6 / 14.6 | 4.8 / 8.6 / 8.6 |
| 500 | 16.2 / 26.0 / 26.0 | 7.8 / 11.3 / 11.3 |
| 1000 | 27.1 / 35.7 / 35.7 | 9.9 / 14.8 / 14.8 |

## Installed qualification and remaining work

- 58 installed Python tests and 18 installed R regression scripts passed. Ten executable README programs passed. Package bindings covered 11 Python files, 57 R function bodies/formals, and five shared assets.
- Chrome verified pointer and keyboard reordering, exact Undo/Redo, palette insertion, the keyboard template chooser, canvas focus, and a 390 px reader. Phone emulation did not exercise physical touch or assistive technology.
- R and Python agreed on template and reorder outputs, native save/reopen, and code reconstruction. Typed node and connector identities, signed zero, and adjacent binary64 values were preserved. The native refusal tests cover a branch, an off-axis step and authored connector semantics.
- In Microsoft PowerPoint, both bilingual pipeline exports retained three attached native connectors and both bilingual process exports retained four through direct edits. Group edits were verified on the reordered process. The SVG export retained the three new stencil instances in the pipeline. External draw.io application editing was not measured.
- Official MCP stdio completed three scripted calls for discovery, reordering, and template creation. Returned documents matched the native witnesses. Independent agent and human trials, token usage, and comparative completion rates were not measured.

[Raw benchmark and verification evidence](professional-10-measurements.json)

This checkpoint qualifies three capability families. Cross-branch and cross-lane moves, path splitting and merging, manual waypoints, wider professional stencil and template coverage, VSDX fidelity, performance and memory coverage of the full workflow set, and independent comparative and accessibility qualification remain open. The evidence does not support Product-Ready 10 or a 12?24-month freeze.


## Section reuse checkpoint

The section API exposes the browser's existing fragment operations to R, Python, and MCP. `CopySection` collects selected nodes and their descendants, keeping internal edges and leaving external links with the source. A section can be saved and reopened as native data. `PasteSection` places it in another diagram with fresh IDs and remaps parent and connector references. The destination keeps its existing records. The browser runtime is byte-identical to the editing, stencil, and template checkpoint.

Installed R and Python tests copied a two-node collection group, reopened the section, and pasted it into an approval diagram at an explicit position. They verified exact internal geometry, metadata, signed zero, the adjacent binary64 value and connector attachments. Both MCP calls passed the same structure checks. Chrome's Copy and Paste controls retained the nested group and internal connector and restored the source through Undo. The Chrome test granted clipboard access to the local fixture. The published section checkpoint binds 11 Python files, 59 R bodies/formals and five shared assets.

[Section pasted into another diagram](../images/template-section-pasted.png)

[Section reuse evidence](professional-10-section-measurements.json)
