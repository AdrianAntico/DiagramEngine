# DiagramEngine 7.0: technical diagramming engineering

## Exact source and scope

Baseline private main: `7053619682fae68ddbd415d91cb5a8bde79f5ba4`. Final implementation freeze: `e82a29412c7ea0cf8fd61a57cfcf1f0fcb6d9c5b`, tree `247b8179acc95d374789675b728cdff66b00364c`. Subsequent documentation/acceptance-driver commits preserve these runtime bytes. The publication receipt records the complete published commit/tree. No other repository's production source was changed.

[Machine-readable evidence](7.0-evidence.json), [actual image hashes](7.0-assets.json), [public signatures](../API.md), [technical semantics](../TECHNICAL-DIAGRAMMING.md), [reader contract](../READER-MODE.md), [export fidelity](../POWERPOINT.md).

## Implemented capabilities

- The existing single canonical store now keeps private validated immutable snapshots. Targeted edits share unaffected data and bounded undo history; caller inputs and public inspection remain detached. Weak certificates cannot retain destroyed diagrams. Render wrappers and geometry-sensitive routing inputs are memoized. React Flow's existing visible-element rendering is preserved, not presented as a new invention.
- Whole layout/gesture results reconcile exactly equal immutable records after full validation. A partial 20-node arrangement in a 5,000-node/9,998-edge document retains the unselected records and DOM. It applies one native transaction; no second layout state or rendering authority was introduced.
- Author/reader explorers lazily materialize fifty results per page and exact properties only when expanded. Search covers supplied labels, kinds and typed identities. Keyboard selection and Focus/F reveal offscreen content without discarding source data or rearranging nodes.
- Phone Properties is a session drawer, initially closed so the canvas remains available. Opening it does not rewrite authored configuration or geometry. Native button Enter behavior is preserved rather than intercepted by canvas shortcuts.
- Existing named `Port` records add literal `value_type` and nullable `max_connections`, consistently enforced in R, Python, prepared Polars/data.table inputs, browser drag/dialog/reconnection, and the existing MCP update operation. Types match only when both are declared; zero blocks a named port, NULL/None is unlimited, a self-loop counts one incident edge. Default node attachments remain explicitly untyped. These are structural declarations, not scientific type inference or workflow execution.
- Literal `uml-component` compartments use the same code/editor/SVG/PowerPoint/interchange model. No complete UML/BPMN/ERD standards conformance is claimed.
- Bounded Mermaid import accepts inline quoted declarations, bare node references and chains. Unsupported directives, executable/click syntax, conflicting declarations and unsafe XML/JSON remain refusals. Three foreign formats retain hash-bound native companions; explicit structural import does not fabricate scientific metadata.
- The same thirteen optional official MCP tools now expose targeted port replacement and anticipated native validation messages. Unexpected server exceptions remain masked. Legacy normalization rejects accessors before cloning; caller isolation, private snapshot reuse, depth limits, typed identities and exact history are regression tested.

## Installed and native acceptance

| Boundary | Result |
|---|---|
| Python | 49/49 installed unittest tests, isolated Python3.12 environment with existing dependencies |
| R | 12/12 installed functional scripts, including20 optimization/PPTX assertions; WindowsR4.5.2, existing dependencies reused |
| JavaScript | Eight model/layout/interchange/store suites pass;57 explicit interchange assertions |
| Exact build identity | 11 source/wheel/installed Python files;48 normalized R body/formal definitions;five paired assets and PowerPoint template |
| Current flagships | Four self-contained programs in each language;exact R/Python native equality;24 reader width cases at1440/768/390 plus eight reader selections |
| Large explorer | Author/reader at1440/768/390;all5,000 nodes and9,998 edges retained, keyboard selection, exact ULP inspection, no horizontal overflow |
| Interaction | Actual typed pointer connection, rejection and changed-endpoint reconnection/back with stable edge identity;dialog and keyboard operation;phone property edit/undo/redo/reopen;complete browser-generated R/Python from the actual edited native capture reconstructs exactly |
| Worker | Actual1,000-node compound solver;busy/stale/reader-transition/destroy/CSP refusal, resource cleanup, no blocking fallback |
| PowerPoint | All eight bilingual flagships opened/rendered/edited in Office;native text/fill/group movement and connector attachments retained. Current scientific downloads re-exported/rendered from final installed packages |
| Agent workflow | Official MCP stdio:23 actual calls across13 tools, four planned invalid-type/Code/Save refusals, zero unexpected failures;exact Python and R reconstruction, native save/reopen and exports |

The agent workflow was authored/executed by the builder. It is not an independent unfamiliar-model trial; tokens and total authoring time are unknown. Reader/author screenshot captures are genuine native application output. The hero is an explicit reader camera focus, not altered node geometry. Stable flagship identity suffixes remain historical identifiers intentionally.

## Performance: measured boundaries

The paired matrix uses identical frozen prepared graphs at50/250/1,000/5,000 nodes and approximately one/two edges per node. Thirty visible label updates per case preserve the native engine, target DOM, all companions and supplied values. Chrome launch flags and per-case frame calibration prevent occluded-window throttling. Initial throttled captures are retained but excluded from foreground timing conclusions.

| Nodes / edges | 6.0 observed DOM median | 7.0 paired observed DOM median | 6.0 max event-loop gap | 7.0 paired max gap |
|---|---:|---:|---:|---:|
|1,000 /999|433.7ms|33.6ms|529.1ms|57.7ms|
|1,000 /1,998|616.7ms|66.6ms|707.9ms|79.8ms|
|5,000 /4,999|5,974.7ms|166.4ms|6,277.7ms|206.2ms|
|5,000 /9,998|6,374.6ms|216.9ms|6,741.3ms|711.2ms|

The paired matrix was frozen at `4dbf0a0`; the exact final `e82a294` largest-case confirmation records233.4ms median observed DOM time,291.5ms p99/max gap (86 interval samples), and46,363,168 collected JS-heap bytes. The paired6.0 collected heap was238,895,432 bytes. Unforced final heap was210,448,516 bytes: do not interpret post-GC data as peak memory or process RSS.

Twenty-node partial layout on5,000/9,998 improved from6,888.6ms to948.9ms final observed DOM/SVG application. The final synchronous/model stage was889.4ms and maximum interval gap940.7ms. Changed visible SVG geometry and retained selected/unselected DOM were checked, not just a model acknowledgment. Caption-offset motion separately preserved all visible connector paths and all node data.

These are ordered engineering observations with actual DOM checks and two frame opportunities, **not compositor completion**, statistical confidence, general superiority or universal frame-rate guarantees. Raw samples, p95/p99, synchronous and automation timings and memory scopes are distinct in the machine record.

Prepared-table host measurements are separate. R construction medians:0.06/0.25/0.99/5.19s at50/250/1,000/5,000 nodes;twenty R host edits:0.40/1.84/7.18/36.25s;standalone HTML:0.40/0.89/3.07/16.12s. R's large-document validation/serialization remains materially slower than browser retained editing. Constructor snapshot certification adds initial work; the separate1,000-node store witness measured43.5ms baseline versus87.7ms candidate construction, while twenty edits improved2,028.6?310.3ms. Do not transfer browser timing to R or claim that all operations became faster.

## Existing host and matched references

The previously qualified ReportIntelligence consumer package was exercised through public R/Python APIs, without production changes:two same-document-ID instances, explicit reader opt-in, independent updates, exact metadata, explicit-style precedence, capture/restore, phone widths and combined print SVGs with22 scoped references/no duplicate IDs. This is not a claim that current RI automatically adopts reader mode. Explicit Fit was required to observe an initially offscreen target; restoration preserves authored document view semantics.

All six standalone README programs execute through the final installed R/Python packages. All363 maintained local Markdown references resolve.

Matched current architecture/process/hierarchy/scientific graphs were rendered directly with local Mermaid12.3.0 and Graphviz16.1.0. Declared node/group/edge counts agree. Raw React Flow12.11.2 accepted physical drags in all four cases. React Flow and ELK0.12.1 are foundations:their richer custom-node possibilities are not treated as inferior alternatives. Mermaid offers concise text-first diagramming;Graphviz offers mature graph-layout output. These are rendering/workflow checks, not equal-cost performance or general product-superiority comparisons.

The prior explicitly approved diagrams.net hierarchy editability result remains6.0-specific. The new visible export body is not byte-identical, so no7.0 hosted-import qualification is transferred and no new external payload was sent. Lucidchart/Visio accounts were unavailable for direct testing;no commercial comparison result or parity claim is asserted.

## Limits and first-failure record

- Full-native R host validation and serialization remain expensive at5,000 nodes;partial native layout can still cause approximately940ms blocking. Broad real-time editing or constant-frame-rate guarantees are not established.
- Current bounds remain5,000 nodes/10,000 edges and native data/geometry limits. Long chains and dense whole-graph Fit views can make text small;use focus/zoom/search. Manual geometry and explicit caller options remain authoritative.
- Routing/caption assistance is bounded, not universally collision-free. Full BPMN execution, complete UML/ERD semantics, crow's-foot inference, arbitrary Mermaid/draw.io support and collaborative editing are not implemented.
- PowerPoint preserves native editable objects and exact source companions, not exact browser paths/fonts or bidirectional import of later Office edits. Named-port constraints remain source data, not Office port UI;custom offset sites can snap to native midpoints. Keep the automatic native companion;Office can remove custom XML. Existing56-inch canvas limits refuse oversized exports.
- Existing dependencies were reused. Other operating systems/browsers, independent accessibility/human-usability certification, calibrated productivity and general competitive/readiness scores remain unqualified.

Preserved firsts include encoding recovery, getter-before-clone and keyboard interception, incorrect library/backend assumptions, BOM/path/typed-key harness failures, occluded frame measurements, a Windows case-insensitive report/native filename collision, unsigned script refusal (no policy change), an undersized newly authored component correctly refused by PowerPoint, invalid archive cwd, prototype-getter test setup, benchmark NULL columns becoming NA, and code-export harness browser-context/trailing-semicolon errors. The benchmark preparation and example sizes were corrected;scientific or security guards were not relaxed. A transient approval-service `Bad Request` executed no action;separately reviewed read-only access succeeded before approved work resumed. Earlier development screenshot filenames were reused before the final frozen e82 image directory;the published asset hashes describe only the final captures.
