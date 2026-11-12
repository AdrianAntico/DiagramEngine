# Product Completion 11.0 acceptance matrix

Baseline `f56fd9ab62656b414af5b55c0f1db51838e3ecfd`, tree `13089e8c4e31c26547f5341590ef2799095316a9`.

Status vocabulary: NOT STARTED, IN PROGRESS, IMPLEMENTED, VERIFIED, BLOCKED ? EXTERNAL DEPENDENCY. VERIFIED requires the entire gate's requested evidence.

| Gate | Status | Required coverage and existing baseline | Evidence and remaining work |
| --- | --- | --- | --- |
| A ? Intelligent process and lanes | IN PROGRESS | Baseline: aligned insert/remove/reorder, group drag and native fragments. Required: cross-branch and lane moves, nonadjacent reorder, explicit branch insert, connected section moves, split/merge, branch and lane room-making, atomic Undo/Redo. | Checkpoint 1 verifies typed transfer into a chosen connection, including a different lane. Checkpoint 2 adds labelled branch and section relocation plus explicit split/merge evidence. Checkpoint 5 verifies room-making past a fixed off-lane branch. Broader layout actions and complete cross-surface demonstrations remain required. |
| B ? Professional layout | IN PROGRESS | Baseline: ELK layered compound layout, Dagre, grid, explicit pinned selection, bounded room-making, caption separation. Required: eight layout families, initial/incremental/full layout, manual geometry, lane placement, routing, spacing, and stability. | Checkpoint 2 exercises installed ELK on eight templates and verifies one exact anchor. Checkpoint 6 keeps regional layout inside its group and clear of excluded siblings. All-family editing, collision, crossing, latency and memory evidence remains required. |
| C ? Editing and connector controls | IN PROGRESS | Baseline: React Flow selection and dragging, clipboard, grouping, guides, snap, styles, layering, endpoint reconnection and typed ports. Required: full pointer and keyboard editing, manual waypoints and dragging, routing, export and persistence. | Checkpoint 3 verifies manual waypoint authoring and persistence in installed R/Python and Chrome, including SVG. Broader connector and long-session acceptance remains required. |
| D ? Stencils, templates and components | IN PROGRESS | Baseline: basic shapes, technical compartments, document/database, three editable templates and native connected-section reuse. Required: twelve distinct templates minimum, complete stencil families, named and discoverable reusable components, paired examples and editable exports. | Checkpoint 1 verifies the twelve-template breadth requirement across installed hosts and Chrome. Checkpoint 4 adds named component files and editor insertion. Checkpoint 8 verifies six standard flowchart stencils. Other stencil families and full cross-surface export qualification remain required. |
| E ? Visual and authoring UX | IN PROGRESS | Baseline: themed responsive editor and reader, contextual controls, prior visual fixtures. Required: typography, hierarchy and responsive visuals, discoverability, eight matched authoring studies with actions/time/corrections/errors/stability. | Checkpoint 2 records eight matched scripted Chrome tasks and a dialog focus improvement. Longer repeated and human studies remain required. |
| F ? Interoperability and editable export | IN PROGRESS | Baseline: native JSON, SVG, editable PowerPoint, bounded draw.io/DOT/Mermaid and native companions. Required: independently authored external fixtures, target-app editability and feasible VSDX scope. | Checkpoint 2 adds a hand-authored draw.io input and actual Office editing of its converted output. Checkpoint 10 verifies literal draw.io flowchart styles and exact companions locally. Wider target-application fidelity and VSDX remain required. |
| G ? Realistic performance and reliability | IN PROGRESS | Baseline: DOM-confirmed edit samples for 25?1,000 objects, eight samples per size for prior reorder. Required: matched editing, dragging, layout, routing, branches, copy/paste, save/reopen and export, sufficient tails, memory and sustained editing. | Checkpoint 1 measures 32 repeated transfers per size with DOM and Chromium heap snapshots. Full matched workflow coverage remains required. |
| H ? Agents, accessibility and qualification | IN PROGRESS | Baseline: scripted MCP, keyboard and responsive checks, documentation-based competitor comparisons. Required: independent agent trials, actual assistive technology, human and hands-on competitor evidence where available. | Checkpoint 9 adds two fresh installed consumer tasks and Chromium focus checks. Human workflow, assistive-technology and touch acceptance and full competitive assessment remain required. |


## Checkpoint 1 ? Lane transfer and twelve editable templates

The source step is selected first, and the destination connection is selected explicitly. One Undo restores both the original lane and its graph. Transfer retains the step, named ports, upstream and trailing connector identities and styles, and unaffected geometry. At this checkpoint the affected connectors had to be unannotated. Authored relationship semantics, incompatible types and ambiguous source paths refuse. Programmatic moves can request existing aligned room-making. Browser proof covers a transfer with an available gap.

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


## Checkpoint 2 ? Connected sections, branch semantics, and keyboard connection editing

- **A:** The same explicit step move works nonadjacently and on a chosen labelled approval branch. The destination's Yes/No decision labels stay on their declared branches. The original path is reconnected, the chosen branch is split into two segments, and the other branch is byte-equivalent at the native-record boundary. Connected sibling sections move as a unit into a destination group, preserving local spacing, parents of descendants, internal and external connector records, and supplied metadata. Chrome demonstrated section Undo/Redo and explicit split/merge using the existing Delete and Add Connection operations. The split and merge are separate intentional edits.
- **B:** Installed ELK ran full arrangement on eight representative families. Each retained the declared nodes, edges and metadata with zero measured sibling-box overlaps before and after. A pinned pipeline node retained its exact position. Host samples include Node startup. The evidence is a bounded overlap and geometry check, without crossing counts, edit-by-edit arrangement, or sustained memory qualification.
- **C/H:** Opening Add connection now focuses the source selector. Tab wraps inside the dialog and Escape or Apply returns focus to the trigger. The matched baseline opened the same dialog with focus still on its outside trigger. This is keyboard/browser evidence. Physical touch, screen readers, independent human tests and independently authored agent trials remain open.
- **E:** Eight scripted Chrome tasks were run on the same authored fixture in baseline and candidate: add shape, change shape, duplicate, group, align, connect, Save/Open, and export SVG. The driver counted actions and native position changes and checked final invariants. Both versions completed the measured runs without corrections. The new dialog focus is the evidenced change. One wall-time sample per task includes browser automation and supports no general speed claim. Save/Open uses a real download and emulated file selection, with a mutation between save and reopen.
- **F:** A hand-authored uncompressed draw.io fixture exercises literal import independently of the DiagramEngine exporter. The standard cylinder presentation hints are supported at the default geometry. Custom cylinder geometry and executable HTML are outside that boundary. The imported topology, text, presets and connector were verified through a rendered, editable PowerPoint export in Microsoft PowerPoint. Visio and draw.io desktop executables were unavailable on this host. The Python-specific [vsdx library](https://github.com/dave-howard/vsdx) and [draw.io's VSDX import](https://www.drawio.com/docs/manual/import/import-formats/) are feasible investigation paths. Direct VSDX conversion remains unimplemented, and there is no target-application fidelity claim for draw.io.

[Branch transfer](../images/product11-approval-moved.png) ? [Connected section](../images/product11-section-moved.png) ? [Arranged service layout](../images/product11-service-arranged.png) ? [Arranged onboarding layout](../images/product11-onboarding-arranged.png) ? [Checkpoint 2 evidence](product-completion-11-section-measurements.json)

Final installed regression: 58 Python tests and 21 R scripts passed. The established 23-call MCP workflow passed with four expected refusals; the new transfer and section tests checked their own native results. The twelve README code programs passed at the first checkpoint, and the second checkpoint retained those programs. The final binding covers 61 R bodies/formals, 11 Python files and five shared assets.

The first transfer benchmark attempts exposed a culled node and an incorrect transformed-coordinate assumption. The final run used an in-view fixture and the observed transform. The first section UI run exposed destination selection clipping; the shipped selector and viewport-safe draft address it. The eight-task harness initially assumed grouping order and left the CLI file chooser modal pending. The recorded run checks the authored group and uses the native file input for explicit emulated selection.

## Checkpoint 3 - Manual connector waypoints

Native version 6 stores up to 64 ordered diagram-coordinate pairs on each edge. R, Python, browser and MCP use the same EdgeParams field. Existing attachments, typed identities, captions and arrow styles stay in their existing fields. Schema version 5 opens with an empty array. The indexed orthogonal router can find a better channel between fixed points, and reports unresolved intersections when the authored constraints preclude a clean route. Copy/paste offsets the pins with the section. Ambiguous process rewiring refuses while pins remain.

Chrome verified six installed fixtures (R and Python crossed with straight, orthogonal and curved routing) using physical pointer selection, context-menu placement, snapped drag, keyboard movement and removal, Undo, SVG and native file reopen. Four additional 768/390-pixel keyboard and attachment checks showed no horizontal overflow. The source routing witness also checks an obstacle move, both anchor points, one continuous path, signed zero and literal uncompressed draw.io round trip. Three cross-language code reconstructions passed in each direction.

Microsoft PowerPoint opened and rendered six presentations, retained six attached native connectors, and saved native text and fill edits. The two representable orthogonal exports carry the adjusted five-segment preset. Straight and curved witness geometry remains exact in the native sidecar. An experimental custom connector geometry was refused by PowerPoint; the published exporter uses supported editable presets. Office may reroute when the endpoint is edited. Top-level draw.io pin coordinates were checked in the XML and parser, without a new target-app editability claim.

Installed results: 61 Python tests, 22 R scripts with preserved inputs, 11 JavaScript scripts, and 25 calls through the MCP stdio transport with four intentional refusals. R installation was Windows R 4.5.2 with host dependencies. The first browser script targeted the wrong context-menu role; a separate narrow driver used an unavailable DOMPoint helper. The first R regression attempts lacked required historical fixtures and output directories. The final checks used the maintained controls and recovered fixtures. No gate receives complete acceptance from this bounded checkpoint.

## Checkpoint 4 - Named reusable component files

CopySection can name a detached section. The same native JSON can be saved, opened and inserted through R, Python, MCP and the editor. The editor Components dialog saves the selected nodes, descendants and internal connections. Insert from the dialog or right-click an explicit canvas placement. Insertion keeps the destination document and settings, remaps component identities and offsets manual waypoints. One Undo removes the insertion. The file retains its source document-level settings and metadata, as with ordinary CopySection.

Installed R and Python tests verified detached names and exact signed-zero and adjacent-binary64 metadata. The R test first used identical on the entire node and found that the existing native JSON bridge can return integer storage for integral numeric values. The recovered test checks exact values and explicitly tests the numeric sentinels. Actual Chrome sessions used each installed host's HTML export to save and reinsert the component twice, retain engine and destination records, verify fresh IDs, and perform Undo and Redo. The first inline toolbar panel clipped its action at 390 pixels. The final native dialog placed the complete action in the viewport and closed with Escape. Both host packages opened both browser-downloaded files. The MCP stdio calls verified named CopySection and PasteSection. These are controlled workflows, with no independent agent or screen-reader claim.

## Checkpoint 5 - Room-making past off-lane branches

An installed predecessor refused when the target had an aligned continuation and a second branch to another lane. The existing make_room operation now follows the sole forward aligned continuation. It keeps off-lane branches fixed and still refuses ambiguous aligned branches, shared destinations, backward aligned routes, obstructions and container boundary violations.

Installed R and Python reproduced the same room-making result. Chrome exercised the existing context action by pointer at 1440 pixels and keyboard at 900 pixels. Three aligned nodes moved. The other lane and branch records, exact binary64 metadata, node and port identities, and mounted engine remained unchanged. The visible branch route followed the moved attachment, and one Undo or Redo restored the complete layout. The first Chrome assertion assumed exact text equality for DOM path coordinates. The final check compares exact model routing and actual DOM coordinates within 0.01 diagram units. The witness retains its previously constrained route around nearby shapes, so there is no collision-free claim. Performance of this branch edit remains unqualified.

## Checkpoint 6 - Regional layout respects excluded siblings and group bounds

The installed predecessor placed a selected ELK result through a fixed sibling and past the right edge of a narrow group. Selected layout now uses the existing clear-space placement strategy shared with section movement. An unanchored selection moves as a unit after solving, and the anchored path respects fixed and excluded siblings. If it cannot fit within the authored container, it refuses atomically. Existing selected connector offsets and records are retained.

Installed R and Python matched each other exactly on the regional witness. Chrome physically selected the three siblings and used **Arrange selection** at 1440 and 900 pixels. The native document kept the unselected sibling and container records, the mounted engine was unchanged, and the actual node DOM positions matched the solved group coordinates. Undo and Redo recovered the before and after records. The small witness logged one wall-to-commit sample per language (193 and 190 ms), which includes browser automation and is not a comparative benchmark. The first positive fixture was itself too narrow once ELK's label span was measured. The corrected fixture has adequate width and still requires the blocker to be avoided. The bounded check covers node rectangles rather than universal connector/caption collision freedom.

## Checkpoint 7 - Local component browsing and preview

The Components dialog can browse a user-selected folder of native section files. Subfolders become categories, search filters file names and categories, and the selected native file is validated before its SVG preview and insertion. The editor retains only the local folder selection for the current mounted session. The preview is limited to 300 nodes and connections. Single-file insertion remains available.

Chrome verified category filtering, text search, an actual loaded SVG preview, native insertion with unchanged destination state, and Undo. The R export at 390 pixels also verified keyboard insertion and visible Close and Insert actions. The first visual pass showed that scrolling the dialog hid its header. The final dialog scrolls its body and keeps the header visible. An early final browser launch reached the loopback server before the installed fixture existed; the completed run uses the final installed assets. This adds component browsing without an independent screen-reader or cross-browser qualification.

## Checkpoint 8 - Flowchart stencils across browser, SVG and editable PowerPoint

Six native shape choices cover start/end, input/output, predefined process, internal storage, preparation and off-page connectors. Existing NodeParams, theme, port, Save/Open and replacement APIs carry them. Browser and SVG port placement follows the new contours. PowerPoint uses existing native flowchart presets and places connector geometry at their actual fixed sites. The companion preserves the exact fractional port offsets. [DrawingML preset definitions](https://apache.googlesource.com/poi/%2B/refs/heads/gsoc2012/src/resources/ooxml/org/apache/poi/xslf/usermodel/presetShapeDefinitions.xml)

Installed R and Python reconstruct the same supplied graph and preserve signed zero. Chrome observed all six stencils in SVG and on the canvas at 1440 and 900 pixels, measured the input/output contour port, and exercised shape replacement and Undo without losing connector records. The first Office visual revealed gaps from bounding-box endpoints despite logically attached connector records. Final renders use native site geometry, and two actual PowerPoint presentations retained eight attached native connectors, six native shape presets each, and editable text and fills. Actual port offsets in Office remain limited by the native preset sites. The final R replay used the completed Python fixture after a premature first invocation. The accumulated installed regression passed 62 Python tests, 25 R scripts and 11 JavaScript scripts on this source. The fixture and tests do not qualify other interchange applications or a complete stencil library.

## Checkpoint 9 - Consumer trials, keyboard continuation and matched transfer

Two fresh agents used public documentation and separate installed hosts. Both created a typed prepared-data process with manual waypoints, saved and reopened a named section, inserted it into a nonempty recipient, and reconstructed code with exact numeric data. Both structurally verified native editable PowerPoint shapes and attached connectors. The R trial reproduced its recipient JSON byte for byte in a fresh process. The agents did not use Office UI. First environment and assertion failures were retained. The API signatures and guides now show the stencil and waypoint fields, mixed-type prepared ID columns, Inspect readback and waypoint translation.

The predecessor sent focus to the page body after the last waypoint was deleted. Chrome at 1440 and 390 pixels now restored focus to the named connection. The keyboard context menu recreated the waypoint with typed port attachments intact. Chromium exposed the focused connection with its actual caption. The first AX harness chose the focused root document rather than the focused connection; the final assertion identifies the focused connection group. This verifies browser keyboard/AX behavior within the tested workflow. It does not qualify assistive technology or touch.

Matched Chrome transfer used the same preserved 25-, 250- and 1000-object diagrams at baseline 59e5a17 and stencil checkpoint 6fdc77e. Both mounted installed runtime assets were source-bound. The only native migration on the original fixtures adds empty waypoint lists. For each size and source, two alternating sessions measured 32 transfers and 32 Undos against observed node DOM transforms. Values below are median / nearest-rank p95 / maximum in milliseconds.

| Objects | Baseline transfer | Candidate transfer | Baseline Undo | Candidate Undo |
| ---: | ---: | ---: | ---: | ---: |
| 25 | 4.4 / 8.4 / 10.1 | 4.7 / 7.1 / 8.3 | 11.8 / 12.9 / 22.7 | 11.45 / 12.6 / 12.6 |
| 250 | 10.4 / 16.5 / 17.1 | 10.55 / 15.8 / 17.2 | 5.2 / 7.0 / 7.6 | 5.15 / 7.2 / 9.5 |
| 1000 | 31.05 / 45.8 / 46.8 | 31.7 / 41.5 / 49.7 | 11.8 / 17.2 / 17.5 | 11.7 / 14.9 / 15.0 |

The samples show similar transfer medians and mixed tail changes in this matched workload. Heap readings are two GC-sensitive snapshots per source and size. There is no sustained-memory or compositor claim.

## Checkpoint 10 - Draw.io flowchart shape interoperability

All six native flowchart shapes now export using recognized uncompressed draw.io styles. Installed R and Python recovered exact documents with companions and the supported geometry and topology through literal import. A separately written XML test covered native shape names, waypoint signed zero and refusals for HTML, unknown perimeters, nonfinite shape options and blank waypoint coordinates. Chrome opened both companion and literal files inside DiagramEngine, observed all six shapes and four connectors, and retained the mounted engine. Literal import normalizes target-specific stencil geometry and remaps source identities according to the external file. [Official draw.io flowchart palette](https://github.com/jgraph/drawio/blob/dev/src/main/webapp/js/diagramly/sidebar/Sidebar-Flowchart.js)

The hosted diagrams.net editor loaded in local-only lockdown mode. The automatic approval review blocked opening the new fixture in that hosted session because earlier authorization covered a different fixture. The file was not opened there and the session was closed. Neither desktop draw.io nor Visio was found at the checked executable locations. New target-app editability and VSDX remain unqualified.

## Remaining implementation and acceptance

1. Add a bounded, persisted manual waypoint representation to the canonical edge model. Verify endpoint attachment and rerouting in the browser, provide keyboard and pointer editing, and qualify SVG and editable PowerPoint before widening its scope.
2. Exercise and improve branched and lane-local incremental layout after insertion, resize and section movement. Record node displacement, crossings, collisions and sustained-memory data at ordinary diagram sizes.
3. Complete the remaining stencil and named-component library. Qualify additional external draw.io fixtures and an explicit VSDX subset against actual applications.
4. Extend the eight scripted tasks to longer end-to-end workflows with repetitions and independent human/agent and assistive-technology evidence. Recheck all eight gates before scoring or freezing the product.

No gate has complete acceptance evidence. Product-Ready 10 and a long-term freeze remain unqualified.
