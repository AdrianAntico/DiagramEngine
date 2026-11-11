# DiagramEngine Engineering Maturity 6.0

**Disposition.** Native staged Fit reduced the median of the measured per-run maximum frame gaps and preserved complete first-destination geometry. It takes longer to prepare and settle the full view. The largest observed gap did not improve in the final replay. The 100 ms target and independent human qualification remain open, so a 12–24 month freeze is not supported.

## Source and method

- Published baseline `080055dfb556269603aa08855e526a546f98aa86`, tree `168e82bf9f976e5e984977c5d8fd86b9ebfea6e5`. [Maturity 5 report](MATURITY-5.md)
- Renderer and reader qualification source `2286d607ddcdb9721b06c0f5127e9d1a2043e6b7`, tree `4a1bee908b921a7452d46f609254e97f3d01916c`. The final installed source `2c98471f8c37c503c4dce255c08e46723c0de180`, tree `101fb130e7c201c876bdb6f0d36f3379dea9f885`, adds the direct inspector action. Later evidence and test files do not change installed runtime.
- Windows, Chrome 157, Python 3.12 and R 4.5.2. Both packages were freshly installed into isolated libraries with existing dependencies. Benchmark pairs use the same packed 10,000-node and 19,998-connection document.
- [Raw measurements, artifact hashes and test outcomes](maturity-6/measurements.json)

## Rendering architecture

Maturity 5 already computed exact destination handles and routes before moving the camera. React Flow still mounted nearly all destination SVG and node wrappers in the camera task. Maturity 6 stages only wrappers outside the current native visibility set. It mounts the actual React Flow nodes, paths, captions and hit targets in bounded batches. The live origin remains visible and interactive. Staged wrappers are excluded from display and focus until the native camera reaches the destination. The existing instance and controlled document stay authoritative. The measured destination handles and camera still commit together.

The first offscreen experiment mounted 2,359 elements and then lost them before the camera moved. No destination element was reused in that run. Moving cleanup to the actual camera handoff retained all 2,359 measured elements in the follow-up. The cached variant avoids recalculating the same origin visibility and suppresses redundant offscreen handle measurement while the origin inputs are unchanged. The editor also instantiates resize controls only for selected, editable nodes and computes technical compartments once per node render.

This implementation has a deliberately narrow build adapter against the pinned React Flow package. Its source anchors fail the build if they drift. It extends viewport culling and passes already measured native positions to the staged wrappers. Native geometry, routing and export kernels are byte-identical to Maturity 5. A second interactive scene, snapshot overlay, independent hit-testing implementation, or alternate accessibility graph was not introduced.

The native scene still has a large atomic visibility and paint cost. In separate diagnostic traces, after-camera layout event totals were 82 to 56 ms, paint 102 to 93 ms, JavaScript function calls 142 to 63 ms, and minor GC 40 to 7 ms. These categories can overlap. The figures are not a causal decomposition or a guarantee about compositor latency. A Canvas, WebGL or tiled compositing path would need to qualify the actual DOM hit targets, keyboard navigation, editing, text and exact geometry before replacing the native SVG scene.

## Matched responsiveness

| Dense workload, six alternating pairs | Maturity 5 | Maturity 6 |
| --- | ---: | ---: |
| Median camera application | 608 ms | 1,188 ms |
| Median complete Fit through two frame opportunities | 1.190 s | 1.617 s |
| Worst complete Fit through two frame opportunities | 1.215 s | 1.898 s |
| Median per-run maximum frame gap | 458 ms | 333 ms |
| Worst observed frame gap | 467 ms | 483 ms |

The original scene remains available for longer while the destination prepares. The renderer checkpoint initially reduced the worst gap from 483 to 350 ms. The final replay preserved the lower median maximum gap, with one 483 ms destination outlier. Median completion increased by 427 ms. Instrumented screencast timings are excluded from this table.

In three separate paired Chrome runs, trusted keyboard delivery to the page had a 278 ms maximum on the baseline and 178 ms on the candidate. The respective medians were 7 and 11 ms. There were 30 and 61 input events within the Fit windows, which differ in duration. This is input delivery to the event handler, not an input-to-photon measurement. Physical pointer selection, Tab, destination drag, and native Undo/Redo also passed on the same renderer.

The matched cold startup replay measured median first confirmed selection of 580 to 592 ms. Worst samples were 729 and 1,097 ms. Thirty matched physical drags per source on the retained 5,000-node graph measured p95 settlement through two frames of 31.2 to 32.1 ms. Neither comparison shows a speedup.

Three repeats per host and source used the same prepared 2,000-node native document. All repeats preserved exact companion records and both signed zero and one ULP. Times are median seconds.

| Installed host/source | Open | Save | Reopen | Targeted edit | HTML export |
| --- | ---: | ---: | ---: | ---: | ---: |
| Python baseline | 0.193 | 0.194 | 0.202 | 0.309 | 0.216 |
| Python candidate | 0.188 | 0.194 | 0.201 | 0.307 | 0.214 |
| R baseline | 0.89 | 1.14 | 0.87 | 0.78 | 1.94 |
| R candidate | 0.91 | 1.16 | 0.91 | 0.78 | 1.98 |

These short replays do not establish a host-side speedup. Full matched pan, zoom, layout, and export timing across every supported graph scale remains open.

## Visual and scientific continuity

- Dense installed R and Python exports showed all 1,594 visible paths in their first captured destination frame, with exact first-to-settled path strings and the same final camera and path hash as the baseline. [Python first frame](maturity-6/dense-first-destination.png) · [R first frame](maturity-6/r-first-destination.png)
- A preserved 10,000-node, 19,038-connection nested graph in Ink retained 1,706, 862 and 632 visible paths at desktop, tablet and phone widths respectively. Each width had complete first and settled geometry and identical baseline/candidate final paths. A sparse three-node fixture also had both paths at the first observed destination. An adjustment during native handle measurement remained present in both versions. Some sparse transitions completed before the screencast delivered a distinct destination frame. [Nested desktop](maturity-6/nested-desktop.png) · [Nested phone](maturity-6/nested-phone.png) · [Sparse phone](maturity-6/sparse-phone.png)
- Chrome verified the original visible element inventory during staging, including that a staged element could not take keyboard focus. An edit cancelled the staged preparation and preserved the origin camera, signed zero and the edited label. A separate trusted interaction replay also verified exact unchanged edge records after cancellation. Repeating Fit cancelled the prior request, retained the Fit button focus and left all destination paths visible with no active preparation shield. Destroying during preparation cancelled the request, removed the scene and refused the stale handle.
- The verified numeric witness preserved both zero signs, the adjacent binary64 value, the minimum subnormal, the maximum safe integer and exact typed endpoints through native styling, layout, Undo/Redo, Save/Open, reconstruction, SVG and three interchange formats. The current read-only ReportIntelligence host `b2de9e1a52070a5608a7704e58278ec1b0d31f5b` preserved signed zero in both R and Python during initial rendering, capture, theme and native reopen.

## Reader and author workflows

A node search result now opens **Declared connections**. The list reports incoming, outgoing, bidirectional, undirected and self relationships from the supplied graph. Follow the connection or jump to the adjacent typed node. The list stays collapsed until requested, and a high-degree node uses 20 rows per page. No relationship is inferred from visual proximity.

Installed R and Python reader tests exercised keyboard navigation at 1440 and 768 px and trusted touch at 390 px. They reached the peer at readable zoom, preserved the exact reader document and stayed inside the viewport. The separate phone hub showed 20 plus four rows and the declared direction distinctions. [Python phone detail](maturity-6/declared-connections-phone.png) · [R phone detail](maturity-6/declared-connections-r.png)

On a 390 ? 500 author canvas, **Diagram properties** previously left the drawer closed on both the published baseline and the initial candidate. It now opens the existing responsive inspector. The ordinary authoring driver passed manual construction, physical connection and resize, reconnection, grouping, Undo/Redo and exports. Its six short-window cases kept the apply footer inside the inspector without horizontal overflow. [Phone authoring at 390 ? 500](maturity-6/inspector-phone-500.png)

The installed gallery covered process, hierarchy, architecture and scientific diagrams, including 24 reader renders and author and selection checks. Shape and typography defaults are shared with ordinary user-created diagrams. A wide or dense graph can still require focused exploration at small widths. Browser input and focus checks do not substitute for human or screen-reader use.

## API, agent and competitive evidence

- R, Python, JavaScript and MCP public signatures are unchanged. README, reader help and AGENTS document how to traverse exact declared links. Paired package assets, R function bodies and signatures are bound to the same source.
- Official MCP stdio and package-only execution each completed 23 operations with four expected refusals and no unexpected errors. The two native documents matched. The task included construction, explicit layout, typed port inspection and edits, refusal recovery, Save/Open, code reconstruction and export. These are reproducible scripted workflows. Unfamiliar-agent success, tokens and human authoring effort remain unmeasured.
- The offscreen reuse experiment compares complete native editor paths with the same exact graph, not an isolated drawing loop. [Maturity 5](MATURITY-5.md#capability-and-evidence-boundaries) contains the scoped Cytoscape, X6, G6 and JointJS adapter replay. [Maturity 3](MATURITY-3.md#alternatives-and-architecture) separates React Flow, graph renderers, commercial tools and ELK layout. This checkpoint adds no commercial ranking or competitive superiority claim.

## Verification and freeze decision

- The browser completed 6,144 edits across two 5,000-node mounts, repeated Fit, cycled themes and viewport widths, and restored the exact graph. All 192 retired handles refused further calls. At equivalent desktop samples from edit 1,024 onward, post-GC heap was 246.48?247.03 MB and listeners stayed at 10,388. After restoring the original view and destroying the companion, post-GC heap was 85.63 MB and one empty detached DIV remained. The active counts reflect the larger repeated-Fit view and are not directly comparable with the prior campaign's smaller visible scene. In a separate same-camera comparison, both versions retained two fitted views with 1,654 paths each and 10,251 listeners. Post-GC JS heap was 168.11 MB on the baseline and 169.69 MB on the candidate, then 53.68 and 54.51 MB after restoration and companion destruction. This is one matched memory witness, not a peak-memory or leak-freedom claim.
- The installed browser retained the exact 10,000-node and 20,000-connection envelope and refused the next connection. Eight installed PowerPoint exports contained native shapes, text and attached connectors. The PowerPoint evidence is structural. No fresh Office UI acceptance is claimed.
- Source qualification passed 58 Python tests, 14 R scripts, 10 JavaScript scripts, 11 Python package file bindings, 52 R body/formal bindings and five paired assets. All six installed README examples ran successfully, and 470 local documentation references checked without broken links.

The strongest evidence covers scientific correctness, native graph continuity, exact persistence, R/Python parity and the specified integration. Functional completeness, visual design, usability, accessibility, agent effectiveness, API coherence, documentation, performance, scalability, reliability, export fidelity, competitive position and maintainability remain qualified only at the observed boundaries. The principal open engineering issue is the visible native commit above 100 ms. Independent human, assistive-technology and multi-platform evidence remains open. NVDA was not found on the test host. No independent Product-Ready 10 score or long-term freeze is assigned.

## Reproduction

Serve the baseline and candidate installed exports as `final/dense.html` and `native/dense.html`. Use the same native input file, without changing its options. Run the [first-frame driver](../../tests/browser_maturity5_continuity.js), [staged cancellation driver](../../tests/browser_maturity6_stage.js), and [trusted keyboard timing driver](../../tests/browser_maturity6_input.js) with Playwright CLI. Use matching `sparse.html` and `nested.html` exports for the [responsive driver](../../tests/browser_maturity6_responsive.js). The dense renderer test deliberately keeps timing and compositor capture separate.
