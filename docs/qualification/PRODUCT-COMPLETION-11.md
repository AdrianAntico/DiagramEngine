# Product Completion 11.0 acceptance matrix

The current [professional workflow comparison](COMPETITIVE-WORKFLOWS.md#current-qualification-policy) defines reproducible acceptance without human recruitment. The records below describe the historical qualification campaigns.

Baseline `f56fd9ab62656b414af5b55c0f1db51838e3ecfd`, tree `13089e8c4e31c26547f5341590ef2799095316a9`.

Status vocabulary: NOT STARTED, IN PROGRESS, IMPLEMENTED, VERIFIED, BLOCKED ? EXTERNAL DEPENDENCY. VERIFIED requires the entire gate's requested evidence.

| Gate | Status | Required coverage and existing baseline | Evidence and remaining work |
| --- | --- | --- | --- |
| A ? Intelligent process and lanes | VERIFIED | Baseline: aligned insert/remove/reorder, group drag and native fragments. Required: cross-branch and lane moves, nonadjacent reorder, explicit branch insert, connected section moves, split/merge, branch and lane room-making, atomic Undo/Redo. | Checkpoints 5, 12 and 16 cover aligned room-making, removal compaction and compound lane transfer in the same edit. Checkpoints 15 and 17 preserve internal routes with moved sections and groups. Checkpoint 24 adds explicit split and join in one browser edit with native R, Python and MCP parity. Checkpoint 27 verifies a nonadjacent same-lane move with an unaffected off-lane branch. Checkpoint 28 verifies typed multiple replacement, branch split/join and cross-branch movement with local room-making. Human studies are tracked in Gates E and H. |
| B ? Professional layout | VERIFIED | Baseline: ELK layered compound layout, Dagre, grid, explicit pinned selection, bounded room-making, caption separation. Required: eight layout families, initial/incremental/full layout, manual geometry, lane placement, routing, spacing, and stability. | Checkpoint 2 exercised eight ELK template families. Checkpoint 6 verified selected regional containment, and the independent template trial held a fixed nested anchor. Checkpoint 26 verifies nested Fit labels and atomic refusal when sibling clearance is unavailable. Checkpoint 30 preserves authored internal routes during nested selected layout in all three solvers. Checkpoint 31 verifies observed crossing removal, pinned displacement and matched regional layout across six sizes. |
| C ? Editing and connector controls | VERIFIED | Baseline: React Flow selection and dragging, clipboard, grouping, guides, snap, styles, layering, endpoint reconnection and typed ports. Required: full pointer and keyboard editing, manual waypoints and dragging, routing, export and persistence. | Checkpoints 3, 9 and 17 verify manual waypoints, keyboard focus recovery and rigid group movement with exact native records. Checkpoint 22 verifies manual routes across a moved multi-selection, including auto-pan. Checkpoint 24 adds dense sustained edits and exact pointer preview, commit and file reopen on 434 authored routes. Checkpoint 29 completes the installed multi-object editor, native connection controls and editable export witness. Human efficiency studies remain in Gates E and H. |
| D ? Stencils, templates and components | VERIFIED | Baseline: basic shapes, technical compartments, document/database, three editable templates and native connected-section reuse. Required: twelve distinct templates minimum, complete stencil families, named and discoverable reusable components, paired examples and editable exports. | Twelve starters have installed preview and reconstruction evidence. Named component files support folder categories, search and preview. Nine new process and deployment stencils have paired host, browser and native PowerPoint evidence. Checkpoint 32 makes all existing stencil choices searchable in the editor. Checkpoint 33 verifies the full shape and technical element inventory, the shared component lifecycle, and editable exports for the supported families. |
| E ? Visual and authoring UX | BLOCKED ? EXTERNAL DEPENDENCY | Baseline: themed responsive editor and reader, contextual controls, prior visual fixtures. Required: typography, hierarchy and responsive visuals, discoverability, eight matched authoring studies with actions/time/corrections/errors/stability. | The installed gallery records authoring, reader, export and reversible editing. Checkpoints 13 and 18 include tablet stability and 390-pixel template and object-finder evidence. Checkpoint 32 verifies stencil discovery and insertion at desktop, tablet and phone widths. Checkpoint 34 completes eight paired automated Chrome workflows. Matched human authoring remains external. |
| F ? Interoperability and editable export | BLOCKED ? EXTERNAL DEPENDENCY | Baseline: native JSON, SVG, editable PowerPoint, bounded draw.io/DOT/Mermaid and native companions. Required: independently authored external fixtures, target-app editability and feasible VSDX scope. | Installed hosts verify exact native companions and bounded literal draw.io, DOT and Mermaid. PowerPoint was edited and rendered directly. SVG paths now carry typed connector IDs. The new hosted draw.io transfer was declined by approval review. Checkpoint 34 verifies mixed-host editable slide composition in PowerPoint. VSDX and target diagrams.net editing remain external. |
| G ? Realistic performance and reliability | VERIFIED | Baseline: DOM-confirmed edit samples for 25?1,000 objects, eight samples per size for prior reorder. Required: matched editing, dragging, layout, routing, branches, copy/paste, save/reopen and export, sufficient tails, memory and sustained editing. | Matched persistence and property edits cover six sizes. Physical drag and Undo use 25 and 1000 objects, with additional transfer, group-route and heap samples. Checkpoint 21 adds a matched three-node bulk style measurement at 1000 objects. Checkpoint 31 adds 384 matched regional arrangements and Undos. Checkpoint 34 completes matched mixed editing and SVG workloads at six sizes, including 128 uninterrupted cycles per source at 1000 objects. |
| H ? Agents, accessibility and qualification | BLOCKED ? EXTERNAL DEPENDENCY | Baseline: scripted MCP, keyboard and responsive checks, documentation-based competitor comparisons. Required: independent agent trials, actual assistive technology, human and hands-on competitor evidence where available. | Four fresh installed consumer trials, keyboard and browser accessibility-tree checks, touch emulation and direct local format renders are recorded. Windows Narrator is installed. Its app-launch approval timed out. The inherited Orca smoke check and current Chrome keyboard checks are bounded. Full assistive-technology and matched human commercial work remain external. |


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

## Checkpoint 11 - Explicit resize with local room-making

ResizeNode updates width and height while keeping the resized node at its authored position. Explicit room-making uses the same bounded placement helper as selected layout and section relocation. Only newly obstructed siblings are displaced. Fixed siblings, group containment, child clipping and insufficient space are checked before committing. Ordinary resize retains its prior behavior. Editor Properties, R, Python, and MCP share the operation. The MCP shape replacement enum now includes all six native flowchart stencils.

Installed R and Python matched on the four-node witness and retained typed links, two authored waypoints, the fixed peer and exact binary64 data. Chrome used the inspector at 1440 and 900 pixels, measured the actual resized DOM and one shifted peer, and restored both in a single Undo/Redo. MCP verified both resize and stencil replacement. Checkpoint 12 adds aligned removal and compaction. Wider compound layout combinations remain open.

A separate matched test compared the original 59e5a17 baseline to 0477b78 across 25, 60, 100, 250, 500 and 1000 objects using a combined style and width update followed by Undo. Each operation awaited real node fill and width. Each size used 32 samples per source and 1000 used 128. At 1000 objects the edit median / p95 / maximum was 11.6 / 16.0 / 23.2 ms on the baseline and 11.8 / 16.1 / 24.1 ms on the candidate. Candidate post-GC heap was 10.11 to 11.40 MiB in both 64-cycle batches at that size. The measurement excludes compositor presentation, and post-GC snapshots do not establish long-session memory stability. This benchmark does not measure the newly added room-making operation.

## Checkpoint 12 - Aligned removal and native persistence

Optional lane compaction removes a step, reconnects its original typed neighbors and moves a forward aligned run in one transaction. Off-lane nodes and branch records remain exact. Obstruction and ambiguous relationship checks run before applying. The default removal retains remaining geometry. Installed R/Python agreed exactly, and Chrome observed node geometry after pointer and keyboard context actions at 1440 and 900 pixels. Undo/Redo restored the complete records.

Matched native persistence used the preserved 25-, 60-, 100-, 250-, 500- and 1000-object fixtures and actual Save/Open file calls. Each host/source/size used 32 warm samples. At 1000 objects the original Python baseline (59e5a17) median was 31.97 ms Save and 39.06 ms Open. At 528d08b it was 35.94 and 43.36 ms. The new empty waypoint array prevented the existing validated-record cache from accepting any EdgeParams record. In a separate matched 32-cycle check, allowing only the validated empty array into that cache reduced Python Save from 36.74 / 40.06 / 40.40 to 32.92 / 35.60 / 35.85 ms and Open from 44.23 / 46.89 / 47.09 to 40.67 / 42.40 / 42.51 ms (median / p95 / maximum). Nonempty waypoint records still receive complete validation. A profile of 24 Save/Open cycles found 48,960 record validations before and 25,152 after, matching the original baseline's count. Native bytes were identical before and after the cache correction. The R 1000-object median at 528d08b was 167.81 ms Save and 156.77 ms Open, versus 167.49 and 154.66 ms at baseline. All measured file reopens checked exact data and signed zero. These are scoped warm local measurements.

## Installed gallery and repeated reader mounts

The opening flowchart image is a real capture from the installed author. Paired R/Python examples reproduce its native records. The lane images show the observed layout before removal and after the existing explicit caption-separation step. Actual caption rectangles overlapped before separation and were disjoint afterward. The operation remains bounded to the tested geometry.

A neutral HTML host loaded the shared Assets once and mounted two reader instances with identical native identities. Installed Python and R each retained independent selection and preserved six node records, four edges, signed zero and the adjacent binary64 value. Each SVG exported 11 IDs, with no common IDs and all arrow references local. This verifies the public embedding contract on the tested host. ReportIntelligence production was not changed or exercised.


## Checkpoint 13 - Template previews and stable tablet editing

The editor groups all twelve starters by purpose and previews their native SVG before making an edit. Cancel leaves the complete document and revision intact. Use template fits the nodes around the canvas controls, preserves the mounted identity and applies one undoable transaction. The R/Python Template constructors and browser LoadTemplate operation keep their existing behavior. The Properties breakpoint measures the workspace, so the sidebar can no longer trigger its own repeated collapse by narrowing the canvas.

Installed Python and R ran all twelve previews in four Chrome sessions: desktop at 1440 by 900, tablet at 820 by 650 and both hosts at 390 by 500 with touch emulation. Chrome observed all four inserted nodes within the canvas and clear of the zoom controls. Escape returned keyboard focus to the launcher, successful insertion focused the canvas, and one Undo restored the exact empty native record. Phone tests used taps for dialog actions. This does not qualify physical mobile hardware or screen readers. [Phone preview](../images/template-preview-phone.png) and [inserted pipeline](../images/template-inserted-phone.png).

Two local direct-render comparisons used the same flowchart and lane topology in Graphviz 16.1.0, Mermaid 12.3.0 and the installed DiagramEngine reader. All retained counts: the flowchart had six nodes and four links, and the lane had five non-group nodes, one group and five links. Graphviz and Mermaid independently spaced the branches. The current literal DOT export flattened the six stencils and used black labels on dark node fills. The literal Mermaid export also flattened those six stencils. Native records and the hash-bound companions preserve their exact shapes. Those observations concern the current export subset, with no equal-cost editor or broad visual ranking claim.


## Checkpoint 14 - Readable and recognizable literal interchange

The matched exports use the same two native witnesses as Checkpoint 13. Graphviz 16.1.0 rendered all six dark-flowchart labels in the authored foreground color. Its standalone drawing distinguishes the data, preparation and off-page geometry, and rounds the terminal box. Mermaid 12.3.0 renders native terminal, data, subprocess, storage and preparation shapes. An off-page node falls back to a Mermaid rectangle. DOT keeps rectangle fallbacks for internal storage and subprocess. Both formats retain the exact native shapes, metadata, routing and positions through their hash-bound companions.

Installed R and Python preserved every native record across both formats and confirmed the literal shape mappings, labels and topology. The lane retained signed zero and the adjacent binary64 value in both hosts and Chrome. The JavaScript interchange suite passed 72 assertions, including malformed and unsupported Mermaid attribute refusals. Graphviz and Mermaid each rendered all declared nodes, groups and links in both witnesses. [Graphviz before](../images/dot-flowchart-before.png), [Graphviz after](../images/dot-flowchart-after.png), and [Mermaid after](../images/mermaid-flowchart-after.png). [Graphviz shape documentation](https://graphviz.org/doc/info/shapes.html) and [Mermaid flowchart syntax](https://mermaid.js.org/syntax/flowchart.html).


## Checkpoint 15 - Move nested sections with their internal routes

Moving a nested section between lanes now translates manual waypoints when both endpoints move with the section. External routes retain their authored world coordinates. The matched predecessor put both internal pins in the old lane after the nodes moved, producing three obstacle intersections in the native route diagnostic. The candidate kept both pins with the moved section and measured zero intersections for that route. Caption placement remains authored, including cases where an explicit caption separation is still useful. [Matched before](../images/section-route-before.png) and [matched after](../images/section-route-after.png).

Installed Python, R and MCP returned the same typed node identities, port attachments, internal translations, unchanged external route and exact metadata, including signed zero and the adjacent binary64 value. Chrome verified the real section controls on both installed hosts at 1440 and 850 pixels, rendered translated pins, undid and redid the entire edit, saved and reopened the downloaded file, and kept the mounted engine. Moving back to the original authored coordinates restored the exact original document in the host fixture.

### Sustained physical drag comparison

Separate matched Chrome sessions used the same 25- and 1000-object fixtures at the campaign baseline 59e5a17 and interchange checkpoint d66eade. At each size and source, two alternating batches produced 32 real pointer drags followed by Undo. The probe checked actual node movement and route settlement, then two animation-frame opportunities. All Undo operations restored the exact native records. Measurements are median / nearest-rank p95 / maximum in milliseconds.

| Objects | Baseline DOM | Candidate DOM | Baseline two frames | Candidate two frames |
| ---: | ---: | ---: | ---: | ---: |
| 25 | 10.70 / 11.70 / 11.90 | 10.65 / 11.30 / 11.60 | 43.40 / 44.10 / 44.40 | 43.30 / 44.00 / 44.20 |
| 1000 | 8.55 / 10.60 / 10.70 | 8.90 / 10.90 / 11.20 | 37.55 / 38.20 / 38.30 | 37.30 / 37.90 / 38.00 |

At 1000 objects the post-GC heap snapshots in both candidate batches were 10.59 to 13.26 MiB, versus approximately 10.38 to 12.98 MiB at baseline. The batches retain authoring history and do not establish leak behavior. The test measures local DOM and frame opportunities, without compositor presentation or a general performance improvement claim.


## Checkpoint 16 - Atomic lane transfer with spacing choices

MoveStep can close the gap in its original aligned lane and make room in the destination in the same operation. The editor exposes these choices through Lane spacing. The default keeps existing spacing. The operation reuses the validated removal and insertion paths. A placement refusal leaves the source and destination exact.

The same prepared cross-lane witness kept the original gap on the predecessor with destination room-making. The candidate compacted only the original forward run while preserving the room made in the destination. The off-lane branch retained its typed endpoints, authored waypoints, signed zero and adjacent binary64 value. Installed R, Python and MCP agreed. Chrome used the controls at 1440 and 850 pixels, observed the moved steps and native routes, then verified exact Undo, Redo and downloaded file reopen on the same mounted engine. [Keep the original gap](../images/lane-transfer-gap.png) and [compact the origin](../images/lane-transfer-compact.png).


## Checkpoint 17 - Carry manual routes with a moved group

A rigid single-group move carries its internal authored waypoint coordinates when the move commits. Pointer preview keeps the existing deferred route behavior. Keyboard movement uses the same translation when one group is moved. Anchors on routes crossing the group boundary stay at their authored world positions. An endpoint that moves independently does not qualify for the group translation.

Chrome moved the same nested section with pointer and keyboard in both installed hosts at 1440 and 900 pixels. Both internal pins moved by the observed 25 and 3 world units and appeared in the rendered route. Undo and Redo restored the complete native records. Browser Save/Open retained the engine, route values, signed zero and adjacent binary64 metadata. Installed Python and R reconstructed all four browser-saved documents using the public Code APIs. [Before](../images/group-drag-route-before.png) and [after](../images/group-drag-route-after.png).

The matched six-node pointer witness used 32 drags per source, with the predecessor retaining the old pins and the candidate settling the new pins. Baseline DOM settlement median / p95 / maximum was 14.8 / 15.3 / 15.5 ms. Candidate settlement was 15.0 / 15.6 / 16.4 ms. Two-frame opportunities measured 48.1 / 48.6 / 48.8 and 48.25 / 48.7 / 48.9 ms respectively. This is a local authoring comparison without compositor or large-group claims.


## Checkpoint 18 - Cloud and manual workflow stencils

The palette and NodeParams now provide Cloud, Manual input and Manual operation. The browser and SVG use the same outlines and contour-aware attachments. The new labels wrap inside the silhouettes. Chrome measured the tested left and right ports within 0.82 diagram units of the drawn paths in both installed hosts. The shape replacement control kept its typed ports, edges and engine through Undo. At 390 pixels the complete diagram fit without horizontal overflow, and Find in diagram located and zoomed to the cloud node. [Installed browser](../images/deployment-stencils-browser.png) and [phone focus](../images/deployment-stencils-phone.png).

PowerPoint emitted native cloud and flowchart geometry. The installed R and Python decks each opened and rendered in PowerPoint with four editable text objects and three attached native connectors. Editing text and fill and saving retained the attachments. Office uses the preset connection sites, while the authored fractional ports and binary64 data remain exact in the companion. Literal draw.io retains all three shape families. Mermaid retains the two manual stencils, and DOT retains manual operation. Their supported fallback geometry remains documented. [Office render](../images/deployment-stencils-office.png) and [DrawingML geometry reference](https://apache.googlesource.com/poi/%2B/refs/heads/gsoc2012/src/resources/ooxml/org/apache/poi/xslf/usermodel/presetShapeDefinitions.xml).

A separate unfamiliar Python consumer selected the Cloud deployment template on installed a671815, preserved the replicated store as a fixed ELK anchor, connected named typed ports, and reproduced exact native bytes from generated code in a fresh process. The saved HTML contained the exact embedded document. OOXML inspection found three attached connectors and two nested zones within the native network group. This trial tested export structure. It used the API documentation and the named template gallery to establish topology and separate typed identities. The API now points readers directly from the Template constructor to that discovery path.


### Commercial workflow reference

This is a documentation comparison. Microsoft documents Excel-to-Visio generation and two-way workbook synchronization. Lucidchart documents CSV process import with swimlanes and an Enterprise data-linking workflow. SmartDraw documents shape-data schemas, CSV/URL import and cloud architecture generation. The draw.io desktop documentation describes offline editing, and the XML documentation distinguishes compressed, uncompressed and multi-page export. DiagramEngine's directly measured evidence covers exact native R/Python/browser records, scoped literal interchange, attached PowerPoint objects and the authoring tasks above. Matched human editing, rendering and performance comparisons in these four products remain unqualified. [Visio](https://support.microsoft.com/en-us/visio/create-a-data-visualizer-diagram), [Lucidchart process import](https://help.lucid.co/hc/en-us/articles/15927090927508-Create-a-process-diagram-from-CSV-import), [Lucidchart data linking](https://help.lucid.co/hc/en-us/articles/16493391394068-Link-data-to-a-Lucidchart-document), [SmartDraw shape data](https://support.smartdraw.com/adding-shape-data), [SmartDraw generation](https://support.smartdraw.com/diagrams-from-data), [draw.io desktop](https://www.drawio.com/docs/security/desktop-secure-diagrams/) and [draw.io XML](https://www2.drawio.com/doc/faq/export-to-xml).


## Checkpoint 19 - Isolated label and connection dialogs

A physical click on the predecessor's toolbar created a node behind both dialogs. The pending label then refused as stale. The editor now uses native modal focus and background isolation for label, compartment and connection editing. A host update can still invalidate a draft, with the reason visible inside the modal.

Installed Python Chrome at 1440 pixels confirmed that the background toolbar remained inert, a label saved on Ctrl+Enter, focus returned to the invoking node, and Escape canceled a stale draft without overwriting a genuine host edit. Chromium exposed the named dialog and excluded the background Add node action from its accessibility tree. Installed R Chrome at 390 by 500 and 390 by 420 kept the routing field and fixed footer reachable through keyboard navigation and internal scrolling. A typed connection used the requested source, target, named ports and routing, preserved signed zero and binary64 metadata, and undid exactly. [Label dialog](../images/authoring-label-dialog.png) and [short phone connection dialog](../images/authoring-connection-dialog.png).


## Checkpoint 20 - Bounded alignment across the public hosts

The predecessor's Align left placed a contained child at local x = -430 while keeping its original parent ID. The same selection now refuses without an edit. Valid sibling alignments and equal-gap distribution remain available. Aligning groups preserves their descendants and carries internal manual route pins with each rigid translation. External route anchors stay authored.

The shared Align operation is discoverable in installed R and Python, the editor and MCP. Both hosts and MCP agreed on the nested typed identities and exact signed-zero/ULP values. Chrome confirmed the refusal, aligned siblings, and group alignment with translated pins at 1440 and 900 pixels. Undo and Redo restored complete records on the same engine. The first browser harness accidentally kept an extra selected node, then repeated the operation after clearing the selection with Escape. [Predecessor overflow](../images/alignment-before.png), [candidate refusal](../images/alignment-preserved.png), and [aligned groups](../images/alignment-groups.png).

### Matched distribution

Chrome distributed three visible siblings on the same 25-, 60-, 100-, 250-, 500- and 1000-object prepared diagrams at campaign baseline 59e5a17 and this checkpoint. Each source and size used 32 operations in alternating batches. The measured interval ends at the observed DOM position and settled route state. Every Undo restored the exact native graph. Results are median / nearest-rank p95 / maximum in milliseconds.

| Objects | Baseline distribute | Candidate distribute | Baseline Undo | Candidate Undo |
| ---: | ---: | ---: | ---: | ---: |
| 25 | 16.35 / 16.60 / 17.90 | 16.40 / 17.40 / 19.40 | 16.50 / 16.70 / 23.40 | 16.40 / 16.60 / 16.60 |
| 60 | 16.20 / 16.50 / 16.90 | 16.10 / 16.60 / 17.20 | 16.20 / 16.40 / 16.40 | 16.30 / 17.30 / 17.50 |
| 100 | 16.00 / 20.10 / 25.00 | 15.90 / 16.20 / 18.20 | 16.00 / 16.30 / 16.30 | 16.10 / 16.30 / 16.40 |
| 250 | 15.30 / 19.00 / 25.90 | 15.20 / 22.50 / 25.40 | 15.30 / 15.70 / 15.80 | 15.30 / 15.60 / 15.70 |
| 500 | 20.70 / 31.00 / 32.90 | 19.75 / 28.60 / 30.10 | 7.30 / 13.40 / 14.20 | 8.55 / 14.50 / 14.60 |
| 1000 | 37.80 / 51.20 / 51.80 | 34.65 / 46.60 / 49.60 | 10.00 / 13.40 / 14.10 | 10.35 / 11.90 / 12.20 |

Tail changes were mixed across sizes. At 1000 objects both candidate batches measured roughly 10.21 to 11.30 MiB post-GC heap, versus 9.98 to 10.98 MiB at baseline. Those two local snapshots cover this workload and its retained history. Compositor and sustained memory behavior are outside this measurement.

## Checkpoint 21 - Batch style edits on retained diagrams

The existing Edit selection action cloned and revalidated the entire graph for a checked style field. Node and connector style-only selections now use the same validated retained update as a single style edit. Unaffected records keep their references, and a style-only no-op keeps the same document. Edits that combine styling with geometry or other configuration continue through full validation.

The matched Chrome workload physically applied one checked border-width field to three nodes in the same prepared 502-node, 498-connector diagram. Each source used 32 operations in alternating batches at 1440 pixels. Exact whole-document comparison with signed-zero awareness allowed only those three widths. Every Undo restored the exact original graph on the same engine. Results are median / nearest-rank p95 / maximum in milliseconds.

| Interval | Predecessor 526110d | Candidate |
| --- | ---: | ---: |
| Apply click to model change | 27.40 / 39.50 / 40.30 | 0.50 / 0.80 / 1.20 |
| Apply click to observed DOM width | 32.45 / 47.20 / 48.20 | 12.20 / 13.00 / 13.20 |
| Profiled source call, 128 samples | 24.574 / 26.981 / 28.040 | 0.292 / 0.427 / 1.088 |

The source profile attributes the predecessor's major costs to recursive data validation and cloning. These figures cover one style field and three selected nodes. The DOM interval ends at an observed width, without compositor timing. A separate 900-pixel Chrome test exported by installed R applied a width to two connectors, checked the visible path style and exact original records, and undid the edit.

Verification used 64 installed Python tests, twelve JavaScript suites, 63 installed R body/formal bindings and five paired assets. The first retained test harness reused a local identifier, then incorrectly treated duplicate IDs as a valid selection. Both failures were preserved and the test now checks the existing refusal. The first R export command lost quotes in the shell and the next omitted the existing dependency library. The corrected standalone script rendered from the installed package. Raw measurements, CPU profiles, driver and browser capture are in DiagramEngine-evidence/bulk-style.

## Checkpoint 22 - Preserve authored routes when moving selected groups together

Moving two selected lanes and a regular shape left the lanes' authored waypoints at their previous world coordinates. This happened when the pointer dragged the regular shape and when the keyboard moved the selection. Both input paths now take the actual moved groups from React Flow and reuse the existing rigid group route translation. The connector joining the two groups keeps its authored world anchors. The correction applies on commit. Consecutive camera-only revisions from auto-pan keep the gesture current. An intervening graph revision still invalidates its route continuation.

At 1440 pixels, actual Chrome clicks selected both lanes and a separate shape. Dragging the shape moved both lanes 20 units right and down and translated each internal route exactly. At 900 pixels, an installed R export used the public selection operation and a physical keyboard arrow. Both rendered their new SVG paths and verified one recorded edit, selection, engine identity, exact signed zero/ULP, Undo/Redo and browser file save/reopen. Four existing single-group regressions also passed in installed R and Python Chrome. [Predecessor](../images/multi-group-routes-before.png) and [candidate](../images/multi-group-routes-after.png).

The first browser attempts put the drag target behind the editor footer or at the auto-pan boundary. Both were retained. A clear hit region provided the matched pointer reproduction without incidental camera revisions. A separate final pointer case deliberately auto-panned. Chrome recorded four camera revisions and one undoable movement. Both lanes' internal routes followed, the cross-lane pins stayed authored, and native Undo/Redo and file reopen were exact. R's first witness invocation ran before the shared fixture was ready. The final installed Python suite passed all 64 tests, along with 11 Python bindings, 63 R body/formal bindings and five paired assets. Native fixtures, screenshots and logs are in DiagramEngine-evidence/multi-drag.

## Checkpoint 23 - Caption separation uses rendered text footprints

Two supplied captions used literal spaces and wrapped to 240 by 50 CSS pixels. At 228 pixels between their anchors, the predecessor's text estimate missed 600 square pixels of actual overlap and reported zero unresolved captions. The existing Separate captions operation now reads mounted caption boxes in world-sized CSS pixels, excluding temporary Fit elements. Unmounted captions still use the established estimate.

Installed Python Chrome at 1440 pixels and installed R Chrome at 900 and 390 pixels removed the actual overlap. At phone width, the user fits the scene before the operation. All three retain both captions within their authored group. Only the requested trailing label offsets may change. The unselected label, both ports, all node geometry, typed identities, signed zero, ULP metadata, the same engine, and Undo/Redo and Save/Open passed exact checks. [Predecessor after pressing Separate captions](../images/caption-footprint-before.png) and [corrected result](../images/caption-footprint-after.png).

The first fixture used closer anchors and separated correctly in the predecessor. The spaced fixture and both original runs remain in DiagramEngine-evidence/caption-footprint. The corrected cases cover mounted captions and an explicit authoring operation. General collision freedom and unmounted-caption accuracy remain outside this evidence.

## Checkpoint 24 - Stage a branch and its join as one graph edit

The existing Add connection dialog now stages several explicit connections. Authors can replace one selected connection when applying them. An installed Chrome workflow replaced a direct process path with two review branches and a shared join in one revision and one Undo. The 1440-pixel Python and 390-by-500-pixel R runs preserved the numeric and text IDs for the separate review steps, named ports, exact metadata and mounted engine. They removed and restaged a draft row, refused a capacity violation without changing the diagram, and verified the saved and reopened graph. Draft focus moves to the target field after staging. The single-connection path remains available.

Installed R and Python constructed the same explicit branch with public Update. MCP used the same operation and refused the over-capacity variant. Fresh cross-language code reconstructed both browser saves with every native value, including signed zero. Microsoft PowerPoint rendered both decks, edited native text and fill, and retained all four attached connectors in each. Office's transparent caption boxes allow a connector to pass through the text in this render. The installed Python suite passed 64 tests. The affected R native, ports, routes and authoring scripts passed, alongside 63 body/formal bindings, 11 Python bindings and five paired assets. The earlier single-connection and label modal tests passed again. [Rendered split and join](../images/staged-process-branch.png) and [phone staging](../images/staged-process-phone.png). The editor requires explicit endpoints and authored relationships. It does not infer how ambiguous paths should merge.

### Sustained connector editing

A fresh install from exact Git source d4e8623, which first supported waypoints, was compared with cc57992. The older retained library's runtime hash differed from that commit, so it was excluded. Each source used 32 physical ArrowDown edits and matching Undo operations on 25, 60, 100, 250, 500 and 1000 objects, plus two separately prepared workloads containing 106 and 434 authored orthogonal routes. All 512 edits reached the expected native SVG path and restored the exact document on Undo. No route performance change was warranted.

| Objects | Original waypoint release DOM median / p95 / max ms | Current candidate DOM median / p95 / max ms |
| ---: | ---: | ---: |
| 25 | 3.90 / 15.70 / 15.90 | 3.60 / 13.90 / 15.80 |
| 60 | 3.90 / 15.70 / 16.00 | 4.00 / 15.70 / 15.90 |
| 100 | 4.35 / 15.90 / 16.30 | 4.45 / 15.80 / 15.80 |
| 250 | 14.00 / 16.00 / 16.00 | 13.90 / 15.80 / 16.10 |
| 500 | 11.00 / 15.80 / 24.00 | 11.85 / 15.10 / 15.80 |
| 1000 | 12.45 / 18.20 / 18.50 | 12.70 / 17.10 / 18.20 |
| 250, 106 manual routes | 13.55 / 15.90 / 16.10 | 14.15 / 16.10 / 16.20 |
| 1000, 434 manual routes | 13.40 / 18.10 / 20.40 | 13.50 / 17.80 / 19.10 |

A separate physical pointer gesture on the 434-route document verified the local draft, snapped final route, exact native change, Undo/Redo and file reopen. Measurements end at the observed SVG path and handle, with native routing marked settled. They do not measure compositor latency or every manual route simultaneously. Raw samples, source bindings, native fixtures, first failures and screen captures are under DiagramEngine-evidence/waypoint-latency.

## Checkpoint 25 - Editable PowerPoint caption backgrounds

Native PowerPoint connector captions use a DrawingML text-run highlight in the resolved node background and authored opacity. The original stroke crossed directly through one caption in the branch example. In the same small Office image region the crossing stroke went from 40 teal pixels to zero on the opaque Paper caption. Ink uses the caller's supplied background, including the two runs of a Unicode multiline caption with authored opacity. The backing follows the text runs inside the existing editable label shape.

R and Python PowerPoint exports differed from their exact predecessor fixtures only by the added caption run properties. Every other package part was byte-identical, including the companion data and object mapping. Actual Microsoft PowerPoint rendered both decks, edited a caption directly in each, saved the resulting deck and retained all four connections with their original named endpoints. The paired export suites and 64 installed Python tests passed. Three focused R export and route scripts, installed exporter body/formals, 63 public R bindings, 11 Python bindings and the five paired assets passed.

[Matched predecessor](../images/powerpoint-caption-before.png) and [native caption background](../images/powerpoint-caption-after.png). Ink, edited decks and structured measurements are in DiagramEngine-evidence/office-captions. Other presentation viewers and arbitrary overlapping shapes remain unqualified. [DrawingML highlight property](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.drawing.highlight).

## Checkpoint 26 - Fit labels inside nested groups

In the installed predecessor, **Fit labels** increased a five-line node from 55 to 122 pixels. It left the previously contained node 27 pixels beyond its immediate group. The explicit operation now expands the containing groups by the needed dimensions and existing layout padding. Every local position stays authored. If expansion would newly overlap a sibling, the operation refuses as a whole and names the obstruction.

In Chrome, installed Python at 1440 pixels and R at 390 pixels grew the outer group, inner group and node to 343, 245 and 122 units. Both nested boundaries retained 28 world units of clearance at their lower edge. At 900 pixels, a downstream sibling prevented expansion without a revision or Undo entry. Both successful runs preserved the original mounted instance, every typed identity, the off-lane route pins, exact signed zero and ULP metadata, Undo/Redo and downloaded native file reopen. [Predecessor overflow](../images/nested-fit-labels-before.png) and [contained result](../images/nested-fit-labels-after.png). Existing authored overflow is preserved. The operation does not rearrange crowded siblings. The final Windows installs passed 64 Python tests, 31 maintained R scripts and twelve JavaScript suites. The paired fixture scripts, 11 Python package bindings, 63 R body/formal bindings and five paired R assets also passed.

### Independent staged-process consumer

A fresh agent using only public documentation and the installed package built a prepared Polars process with distinct numeric and string IDs. One MCP edit replaced its direct connector with a five-edge split and join. Two expected refusals covered port capacity and incompatible declared types. Nine MCP calls took 1.697 seconds in the successful driver run. A fresh Python reconstruction was byte-identical, including the signed-zero records and unrelated relationship. Structural PowerPoint inspection found six native attached connectors. This consumer did not use Office UI. The first SDK attribute error, exact commands and artifacts are in DiagramEngine-evidence/office-captions/independent-agent. The guide now points to the live tool inventory and the complete native edge records used for batch edits.

## Checkpoint 27 - Connector caption stacking and local process captions

Selecting a connected node elevated its native React Flow stroke over the editable caption. In the predecessor's Chrome hit stack, the stroke and its interaction path covered the caption center. Captions now use the same computed React Flow layer as their connector. The longest teal run in the measured caption strip fell from 81 to 4 pixels. Installed Python at 1440 pixels and R at 900 pixels confirmed physical caption selection and keyboard nudging with exact Undo and the same engine. The R witness exercised an authored edge layer of 17 and a selected layer of 1017. [Predecessor](../images/selected-caption-before.png) and [corrected browser](../images/selected-caption-after.png).

The first nonadjacent branching workflow reproduced divergent automatic caption offsets in the browser and headless host. A common estimate made the records agree but put the label near an unrelated connector. A smaller trial search still chose the wrong visual association. Automatic insertion and movement now use one deterministic nearby placement, reusing the existing bounded rectangle placement. The explicit Separate captions operation still uses mounted measurements. Caller-authored offsets are preserved.

The final installed R/Python witnesses moved the selected typed step to x = 620 in the same branching lane. Native and browser documents agreed exactly. The intended caption was 50.9 screen pixels from its own connector and 72.1 from the next nearest. The other nodes, declared ports and off-lane authored pins stayed exact. Browser Undo/Redo and downloaded file reopen succeeded on the same engine. [Nonadjacent branch move](../images/nonadjacent-branch.png).

The first destination-picker test omitted the authored connector label from its expected option text. It then exposed the actual caption offset difference. The original option list, exact raw diff and visual attempts are retained in DiagramEngine-evidence/caption-layer. The installed candidate passed 64 Python tests, five affected R process/route scripts, twelve JavaScript suites, 11 Python bindings, 63 R body/formal bindings and five paired assets. Three additional Chrome cases at 1440, 900 and 390 pixels preserved the earlier explicit Separate captions behavior.

## Checkpoint 28 - Verify explicit process branch and swimlane editing

The predecessor exposed replacement only for a single selected connection. The staged dialog now lists every selected connection by label and typed identity. Replacement remains an explicit choice. In installed Python Chrome at 1440 pixels, physical stroke selection chose numeric 4 and text "4". Installed R Chrome at 390 by 500 pixels applied the same edit through the keyboard. The candidate replaced both old links with four typed connections in one revision and one Undo. A separate audit relationship, authored waypoints and exact metadata stayed unchanged. Undo, Redo and the downloaded file reopened exactly on the same engine. The original one-connection replacement also passed in both hosts.

Installed R, Python and MCP agreed on the prepared whole-graph operation. Leaving the original links in place correctly exceeded declared port capacity and left the graph untouched. In the two browser witnesses, click-to-model took 0.6 ms and the four new paths were observed at 12.4 ms and 6.5 ms. These are single correctness-workflow observations. The 390-pixel view left the unrelated audit path outside the viewport while preserving its native record. [Typed replacement on a phone](../images/multiple-replacement-phone.png).

A separate actual two-branch workflow moved a step from its original technical path into the quality path. The default kept every other position and used free space at (280, 160). Explicit destination room-making placed the step at (340, 238) and moved only the affected quality node from x = 355 to x = 480. The shared downstream merge, other branch and authored audit pins stayed fixed. Both installed hosts and Chrome matched exact records, Undo/Redo and file reopen. The observed click-to-model interval across the four operations was 1.8 to 2.9 ms. [Cross-branch room-making](../images/cross-branch-room.png).

Gate A is verified for the explicit process workflows in this matrix. Together the evidence covers movement within and between branches, cross-lane transfer, connected-section movement, branch insertion with local room-making, staged split and merge, and restoration of complete edits. Ambiguous relationships require authored choices. The evidence includes scoped operation latency, native R/Python and MCP witnesses and actual browser output.

The first replacement dialog mislabeled typed connector IDs as nodes. The final dialog uses the actual identity types. The first phone timer also required an unrelated offscreen edge to mount, then switched to observing the four selected paths. The first cross-branch fixture incorrectly expected the default to refuse and was corrected after the actual off-row placement was read. A focused R ports test needed its evidence directory set. These receipts are in DiagramEngine-evidence/multiple-connections. The final candidate passed 64 installed Python tests, the installed R branch and port witnesses, both MCP outcomes and the exact installed bindings.

## Checkpoint 29 - Professional editing across mounted diagrams and native files

The installed Python and R editors at 1440 and 900 pixels each exercised copy and paste, duplication, grouping and ungrouping, authored front layering, shape replacement and arrowhead editing on the same document. The two selected objects had IDs numeric 7 and text "7". Paste translated both objects and their internal connector pins by 32 units per axis. Duplicate used 24. Group and Ungroup preserved world positions, exact supplied numeric metadata and the other objects. Physical pointer drag displayed a horizontal guide and committed the snapped x position from 60 to 100. The Front operation changed the actual overlapping hit target. The SVG contained the edited circle marker. Undo, Redo and a downloaded file reopen retained the exact typed document on the mounted instance.

A separate actual pointer case refused a type mismatch, connected matching named ports, reattached the same connector to another compatible port and back, observed the changed rendered path, then refused a second connection at capacity. The source nodes and mounted engine stayed exact. Microsoft PowerPoint rendered both final edited browser documents. Each contained one native group, six text objects and an attached native connector. PowerPoint edited text and fill and moved the group with both attachments intact.

These results complete Gate C alongside the existing distribution, alignment, batch style, manual waypoint, group movement and reusable component witnesses. The evidence is scripted interaction. The first combined harness timed out on selection retained after Undo, then exposed an incorrect node-order expectation and omitted the saved inspector flag. The corrected harness establishes selection explicitly, checks typed IDs and compares the exact flag. Raw browser logs, native files and Office outputs are in DiagramEngine-evidence/professional-editor. [Grouped editing and arrowhead](../images/professional-editor-grouped.png).

## Checkpoint 30 - Carry authored routes through regional arrangement

Grid, Dagre and ELK previously moved a selected nested section while leaving its internal route pins at their old world coordinates. The pinned input, unrelated sibling, nested local positions, and links leaving the section stayed exact. Regional arrangement now uses the existing rigid group route operation. It moves only pins on connections whose endpoints both move with that section. A fractional case exposed a false non-rigid decision from rounding nested world-coordinate sums. An exact unchanged local ancestry check now establishes rigidity in that case.

Installed R and Python agreed on the three solvers and the fractional ELK witness. Installed Chrome exercised the same anchored operation at 1440 and 900 pixels and physically selected two shapes and used Arrange selection at 390 pixels. The anchored browser moved the section by (-104.62890625, -195). The corrected native SVG path visibly passes through the translated pins near the two connected nodes. The predecessor drew the route to the old pins below the section. All four browser cases retained exact other records and supported Undo, Redo, and downloaded file reopen on the original mounted engine. The candidate retained the supplied signed zero and one-ULP value. The native routing diagnostic still reported one obstacle intersection for this deliberately tight internal route. [Predecessor](../images/compound-arrangement-before.png) and [candidate](../images/compound-arrangement-after.png).

The first candidate skipped the fractional translation. The first browser verifier incorrectly equated mounted and model-only handle coordinates, then focused an offscreen phone node and sampled before a Fit camera revision had settled. The final verifier reads the actual internal SVG path, waits for Fit to settle and records the layout separately. DiagramEngine-evidence/compound-arrangement retains the failures, screenshots, exact records and scoped timings. The candidate passed 64 installed Python tests, 12 JavaScript suites, the focused installed R layouts, 11 Python bindings, 63 R body/formal bindings and five paired assets.

## Checkpoint 31 - Measure regional layout and close Gate B

The first correct route-preserving candidate added two avoidable full-document operations. At 1000 objects its Chrome layout median/p95 was 203.20/214.80 ms versus 189.35/196.40 ms on the matched parent. A separate Chrome CPU trace of sixteen Layout and Undo pairs showed extra samples in recursive native-data validation. The solver already detaches its input before the worker starts, so the mounted caller no longer duplicates that clone. Route translation builds a detached result. The existing operation validates it once before exposing it. Pointer drag still validates inside the same rollback boundary, and all four installed R/Python pointer and keyboard group-route cases passed.

The final measured fixture arranges one nested section around a pinned sibling. Each case verifies exact unrelated records and native path pins through an actual Chrome DOM observation and complete Undo. There were 32 measured layouts and 32 Undos per source and size, in alternating batches with two warmups per batch. Values are median / nearest-rank p95 / maximum in ms. The interval ends at the observed path and group position, with the route state settled.

| Objects | Parent layout | Corrected layout | Parent Undo | Corrected Undo |
| ---: | --- | --- | --- | --- |
| 25 | 136.45 / 143.7 / 144 | 135.3 / 141.6 / 143.4 | 3.25 / 4.7 / 5.5 | 3.05 / 4.5 / 14.9 |
| 60 | 138.55 / 144.2 / 144.4 | 139.1 / 143.3 / 145.4 | 3.7 / 4.7 / 4.8 | 3.7 / 5.8 / 6 |
| 100 | 139.4 / 149.6 / 151.4 | 140.3 / 148 / 149.5 | 3.45 / 5.2 / 5.4 | 3.75 / 4.8 / 7.1 |
| 250 | 149.75 / 155.2 / 158.6 | 150.9 / 159.7 / 162.4 | 4.55 / 6.4 / 7.2 | 5.5 / 7.4 / 7.5 |
| 500 | 163.9 / 170.3 / 170.3 | 162.4 / 170.5 / 170.5 | 6.6 / 8.5 / 8.5 | 7.7 / 10.1 / 10.1 |
| 1000 | 191.05 / 205.8 / 210.3 | 188.9 / 198.9 / 204 | 10.4 / 12.7 / 12.7 | 11.75 / 14.1 / 14.2 |

At 1000 objects, post-collection heap after each batch was 10.84 MiB on the parent and 11.05 to 11.07 MiB on the corrected candidate. This includes retained history and renderer state. It is neither process RSS nor a leak or sustained-memory qualification. Undo was slightly slower in the largest batches. The long-tail 25-object Undo reached 14.9 ms in one corrected sample.

A separate actual Arrange selection reduced the proper intersection count of two independently rendered straight connectors from one to zero, measured from the SVG path endpoints. Both relationships kept the same topology. The earlier eight installed template cases, bounded insertion/removal/transfer and resize, explicit whole/selected/pinned scopes, rigid nested routing, and crossing case complete Gate B for the supported layouts. General obstacle-free routing is outside this finding. [Crossed input](../images/compound-crossing-before.png) and [arranged output](../images/compound-crossing-after.png).

Raw distributions, profile and the first unmatched-mount attempt are in DiagramEngine-evidence/compound-arrangement. The initial benchmark viewport omitted the measured section. Both sources used the same observed camera and size in the qualified runs. Reproduce with tests/compound_arrangement_bench.py and tests/browser_compound_arrangement_bench.js. Focused installed R/Python and four JavaScript layout/route checks passed after the optimization.

## Checkpoint 32 - Find technical shapes without scrolling the palette

On the predecessor's 390-pixel editor the Cloud stencil ended 870.2 pixels beyond the right edge of the initial palette. The horizontal scroll path still worked. The existing palette now has a search field that stays visible while the results scroll. It filters the same shape and technical-element choices by visible label or identifier. An exact one-match search supports Enter. Ambiguous and empty searches do not create a node. The search is local to the editor and does not change its document or reader mode.

Installed Chrome cases confirmed touch emulation at 390 pixels in Paper, keyboard insertion at 820 pixels in an R-exported Ink editor, and native drag-and-drop at 1440 pixels in Paper. All three showed the authored Cloud contour, the same engine, a single undoable creation, and exact Save/Open. The unrelated numeric ID, signed zero and one-ULP value stayed exact. The browser accessibility roles exposed the search field, choices and result count. There was no horizontal page overflow. [Phone palette search](../images/shape-palette-search-phone.png).

Windows Narrator was present and idle, but the computer-use launch returned an approval timeout. No Narrator process was observed afterward. The Chrome accessibility roles and keyboard actions remain the evidence for this checkpoint.

### Visio evaluation boundary

Visio's application automation class was not registered on the test workstation. The checked paths also lacked desktop diagrams.net and LibreOffice. Microsoft documents how connector geometry and dependent ShapeSheet values may require recalculation when Visio opens an edited file. The vsdx Python project works with existing documents and templates. The Document Liberation Project describes libvisio as an import library. These sources support investigating a template-based converter only with independently authored inputs and an actual target-application edit cycle. VSDX export and import remain unqualified. [Microsoft Visio format](https://learn.microsoft.com/en-us/office/client-developer/visio/how-to-manipulate-the-visio-file-format-programmatically), [vsdx project](https://github.com/dave-howard/vsdx), and [libvisio project scope](https://blog.documentfoundation.org/blog/2019/08/21/updates-from-the-document-liberation-project/).

## Checkpoint 33 - Verify the stencil inventory and improve image labels

Three installed diagrams exercise all 18 geometric shapes and all eight technical element kinds in connected process, storage, architecture, scientific and BPMN workflows. The public Python and generated R programs reconstruct the diagrams. Chrome at 1440 and 900 pixels showed every node and exported every connector. Representative shape selection and resize reached the mounted geometry, and Undo preserved complete typed records. The existing twelve starters and named component lifecycle complete Gate D. [Process stencils](../images/professional-process-stencils.png) and [technical stencils](../images/professional-technical-stencils.png).

The original SVG exposed typed node IDs and left connector paths unidentified in the DOM. Each connector path now carries its typed identity as a JSON data attribute. The browser parsed numeric and string identities separately for both nodes and connectors. The exact native companion and the scoped SVG marker IDs remain intact.

A light raster washed out the Ink image title in both Chrome and PowerPoint. The title now uses the resolved shape fill as backing in Chrome and SVG. The editable PowerPoint title uses the same native text-run highlight in both exporters. Matched software decks differ only in the slide XML, where both writers use color 193441. Image data, companion and connector attachments stayed exact. PowerPoint rendered six decks, edited native text and fill and moved native groups. The 36 attached connectors across those six decks stayed attached. [Office result](../images/professional-image-label-office.png).

Earlier harness calls used an unsupported host SVG entry point and asserted an R double where the supported native identity was an integer. The browser uses its SVG exporter, and R checks the integer alongside the distinct string. The first rendered comparison and all install evidence are in DiagramEngine-evidence/shape-discovery/integrated. The installed source with image backing passed 64 Python tests, both fixture programs and 11 Python, 63 R and five paired asset bindings.

## Checkpoint 34 - Reconcile concurrent private main and qualify the combined candidate

The authenticated private base is e8d986ecff51a7af84393dd05369a98a75d9ccc7, tree 534a9321531167a2af39ab70762331d38f7f0a8c. The local integration preserves both histories. It keeps the named controls, the new slide composition API, and the connector glue fixes alongside staged editing, route preservation, SVG identity and readable labels. The merged source initially rejected the highlight argument in the scaling wrapper. The wrapper now forwards it at both scales. Standalone and framed label backing share the same DrawingML text path.

The installed runtime source is faac3248f81589e85965c7a2c73b0d5808a26d6c, tree 4e529e172184da9dae4fefa3243ba35cf2be4f99. On this source the complete Python discovery run passed 64 tests, the maintained installed R runner passed 31 scripts, and JavaScript passed 12 scripts. The separate slide and connector-glue suites passed five tests and skipped two LibreOffice cases because the app is absent on this workstation. All six installed Chrome drivers passed. The MCP stdio witness applied an exact typed four-connection replacement and refused a port-capacity violation. Package bindings cover 12 Python files, 73 R bodies/formals and five paired assets. The Windows R installation reused installed dependencies.

Microsoft PowerPoint rendered and edited six standalone decks with 36 attached connectors. It also rendered two native components placed on one slide, one through Python and one through R's public bridge. Both components reused numeric and string node and edge IDs internally. Every connection stayed within its own component. A group move and caption edit survived PowerPoint save and reopen with the same ten attachment pairs. Both image and connector captions retained native highlight runs in the framed output. [Edited PowerPoint slide](../images/professional-composed-office.png).

### Paired authoring workflows

Each row is one scripted Chrome run per source. An action is one deliberate browser command. Wall time includes automation and observed completion. No corrective actions were attempted after the predecessor missed the pinned route criterion. These samples establish outcomes and control reachability. Human authoring time and effort remain unmeasured.

| Task | Parent actions / ms | Candidate actions / ms | Result |
| --- | ---: | ---: | --- |
| Find cloud | 2 / 104 | 2 / 80 | Both passed |
| Start from template | 3 / 149 | 3 / 149 | Both passed |
| Copy a connected pair | 4 / 217 | 4 / 225 | Both passed |
| Group and ungroup | 4 / 216 | 4 / 172 | Both passed |
| Resize through the inspector | 4 / 181 | 4 / 174 | Both passed |
| Change connector arrowhead | 4 / 156 | 4 / 152 | Both passed |
| Arrange around a fixed input | 4 / 355 | 4 / 328 | Parent left pins behind. Candidate passed. |
| Save and reopen the typed graph | 3 / 175 | 3 / 169 | Both passed |

### Matched editing sessions

The same prepared input ran in actual Chrome at 25, 60, 100, 250, 500 and 1000 objects. There were 32 measured cycles per source and size, in alternating batches. Each cycle resized a node, copied and pasted a connected nested section, restored both changes and exported SVG. Resize and paste end at observed DOM state. SVG ends at string completion and its native metadata is checked afterward. Each batch includes a downloaded native file and actual reopen with an unchanged document and mounted engine. Values below are median / nearest-rank p95 / maximum in ms.

| Objects | Resize parent | Resize candidate | Copy/paste parent | Copy/paste candidate | SVG parent | SVG candidate |
| ---: | --- | --- | --- | --- | --- | --- |
| 25 | 3.9 / 4.6 / 4.7 | 3.8 / 4.9 / 5.9 | 16.6 / 16.8 / 17.9 | 16.5 / 16.7 / 16.8 | 2.0 / 2.4 / 2.6 | 2.0 / 2.4 / 2.6 |
| 60 | 4.2 / 6.4 / 6.6 | 4.4 / 6.4 / 6.4 | 15.95 / 16.5 / 16.6 | 15.65 / 17.3 / 18.1 | 3.5 / 6.2 / 10.5 | 3.5 / 7.4 / 10.4 |
| 100 | 4.8 / 7.4 / 7.6 | 4.7 / 7.2 / 8 | 15.1 / 18.3 / 27.3 | 15.35 / 22.3 / 27.8 | 4.8 / 8.2 / 12.8 | 5.0 / 7.3 / 7.8 |
| 250 | 6.1 / 11.2 / 11.6 | 6.2 / 10.3 / 11.5 | 22.5 / 32.1 / 33.3 | 22.65 / 33.9 / 34.1 | 11.2 / 21.8 / 27.5 | 10.9 / 15.7 / 16.6 |
| 500 | 8.65 / 14.3 / 16.2 | 8.8 / 13.4 / 17.2 | 35.8 / 46.8 / 50.7 | 36.75 / 46.9 / 65.2 | 20.65 / 25.1 / 26.6 | 20.95 / 26.8 / 27.4 |
| 1000 | 13.7 / 19.3 / 20 | 14.0 / 20.3 / 20.6 | 63.35 / 69.1 / 69.3 | 64.45 / 96.8 / 130.3 | 41.75 / 80.5 / 84.7 | 38.85 / 66.5 / 94.3 |

Two paste outliers landed in the same first corrected 1000-object batch. A new 64-sample replay measured 66.15 / 71.10 / 108.60 ms for the parent and 66.05 / 70.30 / 71.60 ms for the candidate. In separate 128-cycle uninterrupted mounts, paste was 66.25 / 72.80 / 161.70 ms and 67.45 / 72.40 / 111.60 ms. The first p95 increase did not repeat. Post-collection JS heap at the end of those mounts was 13.24 MiB and 13.38 MiB. This includes retained history and renderer state. Process RSS, long-term leak behavior and a universal latency bound remain unqualified.

The earlier matched drag, waypoint, regional layout, branch, batch style and persistence work plus these sessions complete the measured supported envelope for Gate G. The largest paste tails remain above 100 ms in the uninterrupted samples. Candidate source and benchmark timings are scoped to these prepared graphs and workstation.

### Framed title contrast in the final candidate

The initial actual Office render exposed Ink titles on a white host slide with foreground-to-background contrast of 1.14:1. Optional editable component titles now use the resolved diagram background as their native shape fill. The same two panels rendered at 14.39:1 in the tested colors. Removing the two fill elements from the corrected slide XML recovered the exact prior slide XML. Frame geometry, text, attachments and shape IDs stayed exact. PowerPoint again saved and reopened the group move and caption edit with all ten named attachments.

The title correction is installed from 51a3e7204b62c19f65d09ea36bb8905989892a11, tree 5e703d8b04a7cce41fbebac4e21190ba7752cb78. The affected Python suite passed 64 tests and the slide conformance runner passed four with one unavailable LibreOffice case. The existing R bridge participated in the native Office comparison. R runtime and browser assets match the previous verified source. Both actual Office states and the measured pixel comparison are in DiagramEngine-evidence/completion-integration/slide-titles and qualified.

### External acceptance remaining

Gates E, F and H require resources outside the executed workflows. The eight paired authoring cases establish scripted outcomes. Matched human sessions and a fuller assistive-technology exercise remain unavailable. The separate remote Orca smoke check spoke the page and editor status. Toolbar speech was not verified there, and the current Windows Narrator launch approval timed out. The maintained Chromium accessibility-name and keyboard checks pass on the combined source. Independent commercial workflow comparison and verified target-application diagrams.net/VSDX cycles remain open. The hosted diagrams.net transfer was previously declined, and Visio is unavailable here.

Private main advanced after the earlier push was declined by automatic approval review. The combined candidate has a first parent at the new private main and has been verified locally. Publication requires explicit authorization for that exact expected-head fast-forward. No alternate publication route was used. The full session logs, sampled timing distributions, source bindings, screenshots and Office files are in DiagramEngine-evidence/completion-integration.

## Checkpoint 35 - Preserve context-menu keyboard focus

Private main published the verified candidate 420d6321b4231ec9a9c0febcbe70f078a7bfa2d2 with tree 95cf59f3ca348ec4717b493a2ed2b1cdf28f54cb by non-force fast-forward. The installed published fixture then reproduced a keyboard focus loss. Choosing Copy selection from the context menu with Enter closed it and left focus on the page body.

Context actions now restore the invoker before running. Edit label still focuses its textbox and Escape returns to the original node. Delete selection moves focus to the canvas after removing the invoker. Installed R and Python fixtures passed all four paths in Chrome, with exact native Undo and signed zero. The existing toolbar accessibility driver passed. Both installed runtime hashes matched the source assets. Browser evidence is in DiagramEngine-evidence/context-focus. Human and assistive-technology acceptance remains external.

## Remaining acceptance

- Run matched human and assistive-technology studies with available participants and tools.
- Exercise the exact independently authored diagrams.net and VSDX files in their target applications where available and authorized.

Gates A, B, C, D and G are verified. Gates E, F and H remain externally blocked. Product-Ready 10 and a development freeze remain unqualified.

## Professional Product Completion 12.0

The baseline for this continuation is the published focus restoration at 96c9dfa5, followed by the independently published slide connector change a7db6f50. The following evidence extends the existing gates. Their disposition is unchanged.

| Gate | 12.0 evidence and remaining acceptance |
| --- | --- |
| A | The maintained installed R and Python typed lane-transfer regression preserved named ports, topology, signed zero and the adjacent binary64 value. |
| B | Eight installed Python ELK template families passed, including branching, lanes and nested groups. The pinned pipeline anchor retained its authored geometry and the tested layouts had no sibling overlaps. |
| C | Repeated keyboard insertion no longer stacks nodes. Six Chrome cases from installed R and Python at 1440, 900 and 390 px retained the original node and verified Undo, Redo and reopen. Add connection defaults to distinct endpoints when there is a choice. Explicit self-loops still work. |
| D | All twelve installed templates agreed exactly between R and Python. The existing native PowerPoint structure and reconstruction checks passed. |
| E | The matched blank-canvas workflow below removed one endpoint correction in every run. Existing evidence covers scripted visual and authoring cases. Independent human comparison remains open. |
| F | A generic Intake to Review process was created in diagrams.net itself and saved as compressed XML. Installed R and Python preserved both shapes, labels, positions, the directed connector and its attachment identities. Chrome edited a label, downloaded native Save, and reopened it and the draw.io export from fresh mounts. Reopening DiagramEngine-generated files in the target app and native VSDX conversion remain open. |
| G | The matched Chrome run verifies user actions through visible edge and download. It is a small authoring fixture. The earlier 1,000-object memory and sustained-edit evidence remains source-specific. |
| H | Generated code opens as a native modal with focus inside. Escape and Close return focus to View code. Chrome's accessibility tree exposes the code field and excludes background editing controls while open. The downloaded programs reconstructed the exact diagram with installed R and Python. Full assistive technology, physical-device, independent human and agent comparisons remain open. |

### Matched keyboard workflow

One Chrome workstation at 1440 px, alternating installed Python builds, twelve measured runs per build after two warm-ups per build. Start is the first Add node action. Edge readiness requires a rendered connector and exact endpoint readback. Save ends at a successful browser download. Times include automation and are descriptive for this fixture. The p95 equals the maximum at this sample size.

| Observation | Before distinct default | After distinct default |
| --- | ---: | ---: |
| Runs needing an endpoint correction | 12/12 | 0/12 |
| Visible edge, median / p95 (ms) | 106.5 / 134 | 95.5 / 129 |
| Through Save, median / p95 (ms) | 173 / 208 | 165.5 / 212 |

### External fixture boundary

The repository contains the unchanged [editor-authored diagrams.net input](../../tests/editor-authored-process.drawio). DiagramEngine accepts the verified default rectangle, diamond and orthogonal connector presentation. HTML-mode labels are accepted only as plain text and rich markup is refused. Native drawing still derives its own route and label appearance. Multiple pages and unsupported styles remain out of scope.

The public [Visio connector fixture](https://github.com/dave-howard/vsdx/blob/6703e6c2c906bea4051f43525ec9af9dcf735c13/tests/test4_connectors.vsdx) opened in diagrams.net, which displayed three pages and rendered three shapes and two connectors on its first page. The VSDX package uses master-based connector instances and page relationships. Its diagrams.net conversion contains opaque compressed stencils and explicit fractional attachments. DiagramEngine's current bounded importer does not support that representation. This independent conversion does not qualify a DiagramEngine VSDX reader or writer, or Microsoft Visio editing.

The five verified gates remain A, B, C, D and G. E, F and H remain open. No long-term freeze is established by this checkpoint.

## Final interoperability qualification

The VSDX import checkpoint supersedes the earlier absence of a native reader. Its [two public fixtures](../../tests/fixtures/vsdx) preserve source bytes and attribution. The three-page fixture imports its first two pages by exact name and refuses the unsupported third-page network stencils. The imported pages retain three named shapes and two editable attached connectors, including fractional attachment coordinates. Derived controls exercise nested groups, solid styles, polyline waypoints, invalid formats and refusal paths.

Installed R and Python produced equal native documents, preserved cached coordinate values and passed exact Save/Open and draw.io companion restoration. The CLI and MCP reused the same reader. Installed Chrome at 1440 and 390 pixels selected pages through a keyboard-focused modal. Refusing a page left the preceding document intact. Label editing preserved the two connections, and Undo, Redo and actual Save downloads reopened exactly. Microsoft PowerPoint rendered both host exports with two attached editable connectors and three editable text objects. The installed Python suite passed 67 tests and eight subtests with one unavailable LibreOffice check. Installed R and Python package bindings matched the source.

Gate F remains open for broader VSDX stencils and Visio target-app editing. The supported native VSDX path is documented under [VSDX import](../TECHNICAL-DIAGRAMMING.md#vsdx-import). The published browser workflow can be replayed with [the browser driver](../../tests/browser_vsdx.js). Its loopback fixture directory contains copies of both upstream files and blank installed exports at candidate/editor-python.html and candidate/editor-r.html.

### diagrams.net fixed ports and grouped routes

The literal round-trip checkpoint adds explicit normalized fixed attachments for rectangular endpoints. It also translates group-local manual waypoints when both connector endpoints belong to the declared group. The original diagrams.net-authored compressed flowchart remains in the tests. A separate real diagrams.net session opened the literal export of the public Visio fixture, edited a label, and re-exported compressed XML. Installed R and Python read the edited label and both exact attachment fractions.

The [grouped target-app export](../../tests/fixtures/drawio) exercises a lane, two rectangular steps, a database stencil, custom colors, two directed arrows and two manual bends. In a network-isolated diagrams.net editor the label changed, and the target moved the internal connector into the group and wrote its bends in local coordinates. Both installed host importers recovered the same native records and exact document coordinates. Installed Chrome at desktop and phone widths rendered the edited file, downloaded native Save, and reopened it from a fresh mount. This closes the tested diagrams.net target-app cycle in Gate F. It does not qualify arbitrary stencils, unsupported glue, Visio edit acceptance, or VSDX output.

### Integrated workflow and performance evidence

The installed R and Python exports of the edited grouped diagram opened in Microsoft PowerPoint with two attached editable connectors, six text objects and one group. Text, fill and group position were edited in PowerPoint while retaining the connector attachments. The full installed Python suite had 67 passes, eight passing subtests and one unavailable LibreOffice check. R package bindings and the twelve-template and typed lane-transfer witness passed.

A separate checker validated native JSON and PowerPoint connector attachment records from two scripted installed MCP tasks. The workflows discovered the Visio page argument, imported both formats, inspected connectors, edited labels, saved, reopened and exported. Twelve measured tool calls took 897 ms in aggregate on one workstation. They had no tool errors or retries in the measured run. This was scripted, with a separate outcome checker.

The existing Chrome session driver replayed the same 25, 60, 100, 250, 500 and 1,000-object documents from the 0a43846 baseline and the integrated source. It measured 32 cycles per source per size after warmups, and a separate sustained run measured 128 cycles per source at 1,000 objects. Each cycle checked exact unaffected values, signed zero, typed routes, native edit/Undo, SVG contents and the installed renderer. Each batch finished with a real Save and reopen.

| Sustained 1,000-object result | Baseline | Integrated |
| --- | ---: | ---: |
| Resize median / p95 (ms) | 13.5 / 18.5 | 13.5 / 18.8 |
| Paste median / p95 (ms) | 64.0 / 80.1 | 65.5 / 102.1 |
| Paste Undo median / p95 (ms) | 17.9 / 27.9 | 17.6 / 26.9 |
| Post-collection JS heap delta (MB) | 4.41 | 4.52 |

The candidate had a higher observed paste tail in both the short and sustained runs. The timed path includes renderer settling, and these runs do not isolate a cause. The heap numbers are bounded before/after snapshots. They include retained state and do not establish a leak or a memory ceiling.

Gates A, B, C, D and G retain their earlier verified scope. E and H remain open for independent human and agent tasks, physical devices and full assistive technology. F now includes an actual diagrams.net round trip and a bounded native VSDX import. Unsupported Visio stencils, Visio target-app editing and native VSDX writing remain outside the verified scope. The evidence does not establish Product-Ready 10 or a long-term freeze.

## DiagramEngine 13.0 professional qualification

The comparison baseline is `f9b97268469250b6379d3e032d5bdb5c0993e26d`. The first integrated runtime checkpoint is `acc4100677cf195727c8d695a3614083847d198b`. The nested interoperability successor retains that checkpoint's editor and clipboard model behavior.

| Gate | Status | 13.0 evidence |
| --- | --- | --- |
| A. Process and lanes | Verified | Prior scope retained. A blinded public Python task moved a typed step across lanes and edited a branch. |
| B. Professional layout | Verified | Prior scope retained. The matched pinned-layout browser task and blinded nested-anchor check passed. |
| C. Editing and connector controls | Verified | Space opens the inspector for a focused connection. Moving a named endpoint requires an explicit attachment choice. Installed Chrome confirmed keyboard waypoint edits, Undo and Redo. |
| D. Stencils, templates and components | Verified | Prior scope retained. The scripted browser template task and blinded native component reuse task passed. |
| E. Professional human authoring | Open | Eight matched scripted browser workflows passed on both sources. Independent human studies remain pending. |
| F. Interoperability and editable export | Open | Target-authored diagrams.net nested groups round-trip with fixed ports and manual bends. VSDX adds literal Shape Data and a bounded group-local connector subset. Actual Microsoft Visio editing, direct VSDX writing, broader stencils and transformed shapes remain unqualified. |
| G. Performance and reliability | Verified within existing scope | Two matched sustained 1,000-object replays improved paste median and p95. Observed p99 increased. |
| H. Agents and accessibility | Open | A separate checker passed three blinded tasks with no silent errors. Twenty-four axe-core cases passed and Chrome keyboard and accessibility-tree checks passed in the tested scope. Full screen-reader, physical-device and independent human acceptance remain pending. |

### Installed accessibility and authoring

The new keyboard regression verifies native selection, explicit endpoint attachment, waypoint edits and Undo/Redo at 1440 and 390 CSS pixels. Chrome's accessibility tree exposes named ports and the live status region. The axe-core 4.10.3 sample had no violations across 24 cases. No current screen-reader session was verified.

The eight matched browser tasks covered cloud insertion, template insertion, component duplication, group/ungroup, resize, arrowhead editing, pinned layout and save/reopen. Each source passed all eight with 28 scripted actions and zero corrections. The single timings per task describe driver wall time. Independent professional authoring efficiency remains unmeasured.

Three blinded consumers used the baseline's installed Python API for VSDX and editable PowerPoint, typed lane and branch editing, pinned ELK layout, diagrams.net import and component reuse. A separate checker passed all three without silent errors. One task retried lookup because the literal source label retained a trailing newline. The guide now documents resolving display labels to typed IDs without changing the source label. Token totals were unavailable.

### Installed interoperability

| Format | Verified | Remaining boundary |
| --- | --- | --- |
| VSDX | Two pinned upstream fixtures, exact supported page selection, cached geometry and typed connector attachments. Derived fixtures check nested rectangular groups, group-local bends and literal Shape Data, including signed zero. | Unsupported glue, transforms, stencils and fills refuse. Visio editing was unavailable. Template-driven VSDX writing was investigated and is outside this verified importer. |
| diagrams.net | The editor authored two nested groups and exported compressed XML. Installed R and Python retained five nodes, one connector, exact dimensions, nesting, both fixed port offsets and both bends after a literal export reopened and was re-exported in diagrams.net. Actual installed Chrome imported and reopened native Save exactly at desktop and phone widths. | The checked stencil subset includes the database stencil. Arbitrary custom stencils and unsupported styles remain outside the importer. |

Microsoft PowerPoint rendered both nested-diagram exports. Each had one attached native connector, four editable text objects and one editable group. Editing text and fill and moving that group preserved both connector attachments. The two-level native hierarchy is preserved in native Save/Open and the diagrams.net round trip. The tested PowerPoint projection exposes one editable group.

Installed Python passed 67 tests and eight subtests with one LibreOffice check skipped. Installed R matched all 73 function bodies and signatures, five paired runtime assets and the exact native nested-diagram and target re-export records. Twelve Python package files matched source, wheel and installed bytes. The React Flow, ELK, native companion and ReportIntelligence embedding interfaces retain their established contracts.

### Matched Chrome paste performance

Each order used 128 measured cycles per source at 1,000 objects with the same hardware, fixture, browser and collection boundaries. The original 0a43846-to-f9b9726 replay confirmed a p95 increase from 73.4 to 107.4 ms. Its separately timed copy/settle fields were invalid and are excluded.

| Paste metric | Baseline, first order | Candidate, first order | Baseline, reversed | Candidate, reversed |
| --- | ---: | ---: | ---: | ---: |
| Median (ms) | 64.3 | 37.4 | 65.6 | 36.55 |
| p95 (ms) | 81.6 | 45.2 | 71.5 | 58.5 |
| p99 (ms) | 119.2 | 133.2 | 122.9 | 132.5 |
| Maximum (ms) | 242.7 | 159.7 | 140.5 | 132.7 |

The retained model now clones selected records for Copy and shares unaffected records already owned by the immutable store on Paste. Direct Chrome paste-dispatch median fell from 32.5 to 7.2 ms and from 32.65 to 7.2 ms. DOM settlement medians stayed near 28 ms. Those measurements include browser scheduling, rendering and route work. They do not isolate routing cost. Isolated model clone median dropped from 11.19 to 0.12 ms across the measured sequence. Serialization remained at four calls and its measured median rose from 2.82 to 4.63 ms. Post-collection heap deltas of roughly 4.05 to 4.09 MB describe the bounded replay. The higher p99 remains an observed tail limitation.

Five of eight gates are verified within their documented scopes. The evidence does not establish Product-Ready 10. The long-term freeze is deferred.
