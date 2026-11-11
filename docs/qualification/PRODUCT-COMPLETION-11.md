# Product Completion 11.0 acceptance matrix

Baseline `f56fd9ab62656b414af5b55c0f1db51838e3ecfd`, tree `13089e8c4e31c26547f5341590ef2799095316a9`.

Status vocabulary: NOT STARTED, IN PROGRESS, IMPLEMENTED, VERIFIED, BLOCKED ? EXTERNAL DEPENDENCY. VERIFIED requires the entire gate's requested evidence.

| Gate | Status | Required coverage and existing baseline | Evidence and remaining work |
| --- | --- | --- | --- |
| A ? Intelligent process and lanes | IN PROGRESS | Baseline: aligned insert/remove/reorder, group drag and native fragments. Required: cross-branch and lane moves, nonadjacent reorder, explicit branch insert, connected section moves, split/merge, branch and lane room-making, atomic Undo/Redo. | Checkpoint 1 verifies typed transfer into a chosen connection, including a different lane. Complete branching approval, lane, section, split/merge, browser, parity, visual, and timing evidence remain required. |
| B ? Professional layout | IN PROGRESS | Baseline: ELK layered compound layout, Dagre, grid, explicit pinned selection, bounded room-making, caption separation. Required: eight layout families, initial/incremental/full layout, manual geometry, lane placement, routing, spacing, and stability. | Template geometry and explicit existing layout are the starting point. All-family edit, collision, crossing, latency and memory evidence remains required. |
| C ? Editing and connector controls | IN PROGRESS | Baseline: React Flow selection and dragging, clipboard, grouping, guides, snap, styles, layering, endpoint reconnection and typed ports. Required: full pointer and keyboard editing, manual waypoints and dragging, routing, export and persistence. | Audit existing supported flows. Persistent waypoints and cross-surface qualification remain required. |
| D ? Stencils, templates and components | IN PROGRESS | Baseline: basic shapes, technical compartments, document/database, three editable templates and native connected-section reuse. Required: twelve distinct templates minimum, complete stencil families, named and discoverable reusable components, paired examples and editable exports. | Checkpoint 1 verifies the twelve-template breadth requirement across installed hosts and Chrome. Stencil breadth, component discovery and full cross-surface export qualification remain required. |
| E ? Visual and authoring UX | NOT STARTED | Baseline: themed responsive editor and reader, contextual controls, prior visual fixtures. Required: typography, hierarchy and responsive visuals, discoverability, eight matched authoring studies with actions/time/corrections/errors/stability. | Complete matched studies, compare captures, improve and remeasure the highest-friction workflows. |
| F ? Interoperability and editable export | IN PROGRESS | Baseline: native JSON, SVG, editable PowerPoint, bounded draw.io/DOT/Mermaid and native companions. Required: independently authored external fixtures, target-app editability and feasible VSDX scope. | Existing Office qualification is scoped. Independent fixtures, hands-on external fidelity and VSDX assessment remain required. |
| G ? Realistic performance and reliability | IN PROGRESS | Baseline: DOM-confirmed edit samples for 25?1,000 objects, eight samples per size for prior reorder. Required: matched editing, dragging, layout, routing, branches, copy/paste, save/reopen and export, sufficient tails, memory and sustained editing. | Checkpoint 1 measures 32 repeated transfers per size with DOM and Chromium heap snapshots. Full matched workflow coverage remains required. |
| H ? Agents, accessibility and qualification | NOT STARTED | Baseline: scripted MCP, keyboard and responsive checks, documentation-based competitor comparisons. Required: independent agent trials, actual assistive technology, human and hands-on competitor evidence where available. | Scripted evidence cannot qualify this gate. Independent task methodology, screen reader, touch, accessibility and full competitive assessment remain required. |


## Checkpoint 1 ? Lane transfer and twelve editable templates

The source step is selected first, and the destination connection is selected explicitly. One Undo restores both the original lane and its graph. Transfer retains the step, named ports, upstream and trailing connector identities and styles, and unaffected geometry. The affected connectors must be unannotated. Authored relationship semantics, incompatible types and ambiguous source paths refuse. Programmatic moves can request existing aligned room-making. Browser proof covers a transfer with an available gap.

The twelve named templates cover approval, data, experiment, incident, onboarding, organization, eligibility, services, cloud, release, dependencies and handoff. They share the existing diagram model and are editable through the chooser and public APIs. The authorship and output tests cover:
- Pointer transfer at 1440 px and keyboard transfer on an R-generated page at 900 px, with one Undo/Redo operation, exact typed endpoints, signed zero and unchanged companion geometry.
- Twelve R/Python template matches, native saves and Python reconstruction. All twelve installed Chrome renders passed the node/SVG identity count, desktop overflow check and the native bounded routing obstacle diagnostic. These checks do not constitute a crossing or collision qualification of the whole product.
- Python verified native PowerPoint attachments in all twelve template packages. Microsoft PowerPoint rendered and retained attached connectors after direct editing of the bilingual transfer plus the cloud, onboarding and organization outputs. These are DiagramEngine-generated exports.
- Installed Python regression suite 58 passed. Two scripted MCP calls validated template and transfer parity. All twelve README programs passed. Source bindings cover 11 Python files, 60 R function bodies/formals and five paired assets.

[Before transfer](../images/product11-transfer-before.png) ? [After transfer](../images/product11-transfer-after.png) ? [Template gallery](../TEMPLATES-11.md) ? [Raw evidence](product-completion-11-measurements.json)

### Scoped performance

Chrome completed 32 transfers and Undo operations per size. Values below are median / nearest-rank p95 / maximum in milliseconds, ending at the observed node transform. Browser heap values are CDP used-size snapshots before and after each run, in MiB. They are GC-sensitive snapshots, with no sustained-memory, RSS or compositor claim. The old release had no equivalent single transfer, and these samples do not qualify matched whole-workflow speed.

| Objects | Transfer | Undo | JS heap before ? after |
| ---: | ---: | ---: | ---: |
| 25 | 4.3 / 6.7 / 8.5 | 12.0 / 12.7 / 12.7 | 45.0 ? 47.1 |
| 60 | 5.3 / 8.2 / 9.9 | 10.6 / 11.3 / 11.4 | 55.6 ? 59.7 |
| 100 | 6.7 / 10.8 / 11.0 | 8.8 / 9.8 / 11.7 | 60.6 ? 80.4 |
| 250 | 10.9 / 18.4 / 19.7 | 5.3 / 6.7 / 13.7 | 93.3 ? 86.3 |
| 500 | 18.8 / 24.3 / 29.9 | 7.9 / 14.6 / 15.0 | 103.3 ? 92.9 |
| 1000 | 33.6 / 40.6 / 51.7 | 12.4 / 20.6 / 30.6 | 121.5 ? 135.7 |
