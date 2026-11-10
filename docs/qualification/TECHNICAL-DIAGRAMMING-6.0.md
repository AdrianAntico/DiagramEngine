# DiagramEngine 6.0: technical diagramming qualification

## Source and scope

Starting private main: `8ca746d699ecc36b739aa0f0826f522d6f69ab3f` (5.2). Python/browser runtime frozen at `14117a8f3e9f24c036388ee49cad1a82e4531969`; corrected R runtime at `ada6129572ff73ebf1b40eb4502eb66cc4bf76c9`. Subsequent qualification/documentation commits preserve those runtime bytes. The exact published commit/tree is recorded by the publication receipt. No other package was modified.

[Machine-readable results](6.0-evidence.json), [unaltered image provenance](6.0-assets.json), [technical contract](../TECHNICAL-DIAGRAMMING.md), [public signatures](../API.md) and [superseded test expectations](6.0-TEST-CONTRACTS.md).

## Implemented vertical slices

- Pinned ELK 0.12.1 layered compound layout: nested groups, cross-hierarchy edges, four directions, named ports, label placement, group containment, explicit selected siblings and fixed anchors. Uses the existing canonical model and one undoable transaction. Manual positions remain unchanged unless layout is explicitly requested.
- Browser ELK runs in a disposable native worker. Concurrent solves refuse; intervening revisions, reader-mode changes and destruction reject/cancel pending work. Worker errors and CSP restrictions refuse without a blocking main-thread fallback. Native model events remain model acknowledgments, not compositor claims.
- Explicit NodeContentParams for UML classes, ERD entities, services and bounded BPMN tasks/events/gateways. Literal compartments work through typed R/Python APIs, prepared Polars/data.table rows, the property inspector and direct keyboard/pointer editing, SVG, native PowerPoint, code and persistence. Omitted geometry gets bounded content-aware initial sizing; authored geometry wins.
- Shared strict Mermaid flowchart, directed DOT and uncompressed single-page draw.io subset interchange. Hash-bound exact native companions refuse stale visible content by default; explicit preserve=False parses the foreign representation without inventing hidden scientific metadata. Browser imports are revision guarded. XML declarations/entities, duplicate JSON keys, unsupported syntax and unsafe/ambiguous structures refuse.
- Optional official MCP stdio transport: 13 discoverable tools, strict raw input schemas, explicit workspace file operations and no second document registry. Same public operations support inspect/update/arrange/validate/code/save/open/import/export.
- R quoting-cache correction: an environment-key cache could reject long Unicode strings, including embedded interchange companions. Strings over 1,024 UTF-8 bytes now bypass that cache and use the existing JSON quoting path. The 17-digit numeric serializer is unchanged. A 5,000-character Unicode regression preserves exact binary64 metadata and all three interchange round trips.

## Installed tests and actual browser evidence

| Boundary | Actual result |
|---|---|
| Python package | 46/46 unittest tests pass in isolated no-system-site Python 3.12.6 environment |
| R package | All 11 installed regression scripts pass; immutable source archive, Windows R 4.5.2, existing dependencies reused |
| Shared model | Six Node.js modules pass, including 42 explicit interchange assertions |
| Build identity | 11 Python source/wheel/installed file bindings, five paired assets plus PowerPoint template, 45 R body/formal bindings |
| Compound layout | R/Python desktop/tablet/phone browser geometry, containment, same React Flow instance, typed IDs, exact metadata, undo/redo, stale-result and reader refusals |
| Technical editing | R/Python at 1440/768/390px; eight visible compartment blocks, direct footer editing, keyboard traversal, inspector editing, two undo/redos, exact geometry/metadata and literal-text no-execution checks |
| Flagships | Eight independently executed bilingual programs; four exact R/Python native-document pairs; 24 reader resize cases, eight author captures, reader selection does not change authored state |
| Worker | Actual 1,000-node concurrent/stale/reader/destroy and blocked-CSP probes; resources released, no fallback, document and instance unchanged on refusal |
| Agent | Official MCP stdio client/server runs all 13-tool workflow, schema discovery, strict numeric and unknown-argument refusals, exact typed values and path-escape refusals |
| PowerPoint | All eight current flagship files opened/rendered/individually edited in Microsoft PowerPoint; exact source XML, unique IDs, valid relationships, complete wrapper maps and attached connectors separately inspected. Two technical-compartment files additionally verify editable body text and group movement |
| Public RI adapter | Preserved qualified installed ReportIntelligence 11.0.0; R/Python duplicate-ID isolation, targeted update, theme inheritance, native instance continuity, reader restore, print SVG scoped references and phone overflow pass. No RI source modifications or claim about newer RI versions |

Screenshots are real Chrome/Office output, copied byte-for-byte. Overview fit makes large graphs small; the hero is an explicitly identified camera-only detail. No scientific layout was cosmetically altered for a capture. All six final README programs execute through installed packages. Eight actual browser-generated R/Python programs from the R/Python content and compound-layout edits reconstruct their exact native documents in fresh host processes. Native Save/Open and both code-generation modes are additionally covered by installed tests.

## Performance

Same maintained prepared workloads: 50/250/1,000 nodes, 47/237/950 edges, 20 label-only host updates, exact metadata, source immutability and unchanged companions. Seconds, one ordered run per installed language, not a calibrated cross-language ranking:

| Nodes | Python construct | Python HTML | Python 20 updates | R construct | R HTML | R 20 updates |
|---:|---:|---:|---:|---:|---:|---:|
| 50 | 0.0089 | 0.0237 | 0.2068 | 0.03 | 0.33 | 0.29 |
| 250 | 0.0406 | 0.0669 | 1.0196 | 0.12 | 0.72 | 1.53 |
| 1,000 | 0.1593 | 0.2268 | 4.0685 | 0.55 | 2.71 | 6.30 |

Actual installed Chrome witnesses, milliseconds. SVG median is three synchronous exports; layout is solve plus model application, not a compositor measure:

| Nodes | SVG median | 20 synchronous browser updates | ELK solve + apply | Maximum observed event-loop gap |
|---:|---:|---:|---:|---:|
| 50 | 7.1 | 182.8 | 210.0 | 39.7 |
| 250 | 26.9 | 716.1 | 360.3 | 60.4 |
| 1,000 | 109.7 | 2648.5 | 874.0 | 296.3 |

Actual final label DOM and physical drag were verified after updates; flow identities and unrelated node DOM remained unchanged. Gesture automation wall times (5.3-7.6s) include browser automation overhead and are not input-latency measurements. An earlier same-input in-thread solver witness had an 867ms maximum gap; offloading reduced the witnessed gap, but 1,000-node React/model application still blocks for hundreds of milliseconds. Small-graph worker startup adds overhead. No universal performance improvement, rendering-completion timing, memory, or million-node claim.

## Reproducible comparisons

`tools/compare6.mjs` uses the exact final visible exported topology in four examples. Actual local Chrome renders verify Mermaid 12.3.0 and Graphviz 16.1.0 (@viz-js/viz 3.31.0) leaf/group/edge counts; raw React Flow 12.11.2 uses the same supplied positions and supports physical drag with stable instances. DiagramEngine itself uses React Flow and ELK; their extensibility is a strength, not an inferior competing engine.

Graphviz/ELK provide strong graph arrangement, Mermaid concise text rendering, raw React Flow flexible custom editing, while DiagramEngine adds typed bilingual records, exact native companions and its authoring/export lifecycle. Render-call timings have different obligations and do not establish an equal-cost productivity or superiority ranking. Hosted draw.io file import was rejected by automatic approval review as an unapproved external payload transfer; it was not retried. Local draw.io XML parsing/export/exact native round trips are tested. Lucidchart/Visio workflows were not directly tested; no commercial ranking or equivalent feature-completeness claim.

## Remaining limitations

- Semantic roles are deliberately bounded. No complete BPMN/UML/ERD conformance, process execution, crowfoot relationship grammar, inferred schemas, causality or scientific estimators.
- ELK layered is the supported added solver. No universal crossing-free routing, optimal constraint solving, or guaranteed collision-free caption placement. Fixed anchors preserve exact authored records and can require explicit containment work.
- Literal labels do not support arbitrary HTML/rich-text markup. Explicit very small node geometry can clip; Fit labels is explicit. PowerPoint refuses compartments that exceed the available height instead of silently dropping them.
- Mermaid accepts the declared quoted-literal flowchart/subgraph subset; DOT accepts directed compound graphs and bounded attributes with hex colors. Group-endpoint DOT export refuses. draw.io supports uncompressed single-page literal mxCells, not compressed/multi-page/HTML shapes, arbitrary routing points or every editor style. Foreign visible presentation is approximate; the validated native companion is exact only while the visible body hash matches.
- Node.js 18+ is required for host compound Arrange/interchange, optional MCP requires Python 3.11+, and browser compound layout needs Web Crypto and worker-src blob permission. CSP failures preserve data and refuse; they are not silently simulated successes.
- Filesystem confinement rejects tested absolute/traversal paths; it is not a formal hostile-process or symlink-race sandbox. The CLI/MCP intentionally do not execute generated user code.
- Native PowerPoint is editable, but Office may normalize groups/fonts/wrapping and attached connector routes differ from browser detours. Embedded JSON and companion preserve the source, not later Office edits. No PowerPoint reverse import.
- Windows R 4.5.2/Python 3.12.6/Chrome/Office only. R dependencies were reused. No broad cross-platform, accessibility certification, RSS/compositor, commercial parity or independent readiness certification.

## Preserved first failures and corrections

Intermediate packages and raw external receipts remain recoverable. Meaningful failures included initial nested header padding and label-container offsets, worker adapter cleanup, Unicode characters damaged by a PowerShell ASCII harness, literal XML newline encoding, strict-MCP discovery schema exposure, a stale native-v3 test expectation, the R long-Unicode quoting cache, old PPTX mapping-count expectations, premature browser edge-DOM observation, and a CSP harness that inserted no policy into headless HTML. Production errors were corrected; harness errors were corrected without weakening model or value checks. The first generic PowerPoint group assertion incorrectly treated event/gateway roles as compartment-bearing; the independent verifier now matches the four explicitly supported compartment kinds and checks every group mapping.

No release score is awarded. This milestone delivers working bounded capabilities and source-specific evidence, with the limitations above explicit.
