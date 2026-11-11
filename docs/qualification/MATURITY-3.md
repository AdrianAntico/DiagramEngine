# DiagramEngine Engineering Maturity 3.0

**Long-term freeze remains unqualified.** The dense workload meets the two-second Fit target through verified SVG completion. The browser still has a material viewport pause. Human assistive-technology qualification and the downstream exact-number contract remain open.

## Source

- Published baseline `4b06090f5168a3b0187c8f7202d59da657242b54`, tree `abf38efd5c1139da7bd76e666422bff0f2d7785e`. [Baseline qualification](FINAL-CLOSURE-2.md)
- Installed runtime `7f4e2257ed97ae2a8bac4cefae66a331ab6e1aac`, tree `e9c75af4ceafd911b221f91f9f01ce3ca5483cda`. The publication adds verification artifacts and drivers.
- Windows 10 Pro, AMD Threadripper 3970X, Chrome 157, Node 24.18, R 4.5.2 and Python 3.12. R and Python used isolated engine installs with existing dependencies.
- Baseline and candidate used the same packed 10,000-node / 19,998-edge dense witness. A separate 20,000-edge witness verifies the exact supported capacity. The graph geometry, schema, persistence format, package version and public R/Python APIs are unchanged.

## Root cause and optimization cycles

1. **Collision scoring.** Chrome samples concentrated in obstacle lookup and segment collision counting before and after camera application. Candidate discovery still uses the original ordered two-dimensional tile lookup. Collision scoring now indexes starts and ends of the intervals crossing an exact line. Two rank queries count strict overlaps, then the existing endpoint and ancestor exemptions are applied. Original candidate order, tie-breaking and incremental invalidation footprints are preserved. Indexed routing reduced median Fit from 4.65 to 2.61 seconds in its matched four-pair run.
2. **Bounds work.** An unlabeled route whose entire candidate envelope lies inside the existing Fit bounds cannot expand those bounds. Fit omits scoring only after that proof, including the existing one-pixel extent. Labeled and boundary-relevant routes remain evaluated. Candidate construction now stops at the original deterministic stop rule. This reduced the camera promise to about one second while preserving the exact viewport.
3. **Destination rendering.** React Flow's projected handle positions differ from measured browser positions. Precomputing against projected handles still left routing, reconciliation, layout and paint in a single destination burst. In the dense path, React Flow now measures the destination nodes first. During that phase, already mounted and selected edges remain available. The engine prepares newly visible orthogonal routes against measured handles in cancellable slices, then mounts those edges together. Fit waits for the draw before resolving. A superseding edit, changed camera or destruction invalidates the pending draw. The staging set lives only in the renderer and adds no native document state.

4. **Native startup scanning.** The Chrome startup profile found 260 samples in the original parser function, whose duplicate-key pass built a token stream. Native JSON.parse still validates grammar and owns all number conversion. A linear key scan now checks ordinary and escaped duplicate names without allocating punctuation or value tokens. On eight matched Node samples per parser, parse plus duplicate validation fell from 424 ms to 179 ms. The installed tests include signed zero, the minimum positive subnormal and escaped duplicate refusals.

### Matched final results

| Dense workload, six pairs | Baseline | Candidate |
| --- | ---: | ---: |
| Fit promise, median | 4.53 s | 1.34 s |
| Fit through two frame opportunities, median | 5.29 s | 1.47 s |
| Fit through two frame opportunities, worst | 5.52 s | 1.53 s |
| Worst observed frame opportunity gap | 1300 ms | 450 ms |

Each pair checked the same camera and all 1,594 visible SVG path strings. Selection used physical input during Fit. The dedicated transition probe used trusted Chrome pointer events to select a destination node during drawing and retained that selection. A separate authored edit cancelled the pending draw, restored all 1,594 edges and preserved native companion values. There were 39,036 full exact route comparisons on dense and nested graphs, repeated after a targeted node/group move, with a separate check that incremental invalidation reused unaffected paths. Frame opportunities report browser scheduling and verified DOM presence. They do not establish compositor timing.

The baseline CPU trace found about 130 ms of browser layout and 106 ms of paint after applying the camera, besides route and React work. The two-phase trace recorded about 45 ms of layout and 99 ms of paint in that window and still showed work in route scoring, measurement, allocation and reconciliation. These are trace event sums from diagnostic runs. Nested events can overlap.

| Matched drag settlement through two frames, 30 samples per version | Median | p95 | Worst |
| --- | ---: | ---: | ---: |
| Baseline | 33.2 ms | 38.0 ms | 38.0 ms |
| Candidate | 27.4 ms | 31.5 ms | 31.5 ms |

Actual pointer drags retained the flow, unaffected records and undo history. The earlier high-tail sample did not recur in this replay. The new distributions are scoped to the tested fixture and environment.

### Startup and persistence

Twenty Chrome runs per version and cache mode measured actual first selection. Times are seconds, shown as median / nearest-rank p95 / worst / sample SD.

| Mode | Baseline | Candidate |
| --- | ---: | ---: |
| Cache disabled | 1.556 / 1.588 / 1.613 / 0.131 | 1.245 / 1.395 / 1.413 / 0.270 |
| Warm navigation | 1.551 / 1.606 / 2.547 / 0.291 | 1.270 / 1.419 / 1.420 / 0.156 |

The previous multi-second loopback server delay did not recur. In a separate cache-disabled trusted-input probe, the median first physically hittable node improved from 743 to 515 ms. Median selection improved from 750 to 526 ms. One candidate selection reached 1181 ms after the node was already hittable and trusted pointer-down had occurred. That interaction tail is separate from HTTP delivery. These local measurements do not qualify deployment transport.

The native host replay used three trials per version on the same prepared 2,000-node subgraph. Values below are median seconds. All trials preserved exact companion records. Differences at this sample size do not establish host speedups.

| Installed host | Open | Save | Reopen | Targeted geometry edit | HTML export |
| --- | ---: | ---: | ---: | ---: | ---: |
| py-baseline | 0.185 | 0.189 | 0.194 | 0.302 | 0.217 |
| py-final | 0.182 | 0.184 | 0.202 | 0.297 | 0.203 |
| r-baseline | 0.860 | 1.160 | 0.840 | 0.780 | 1.900 |
| r-final | 0.920 | 1.120 | 0.860 | 0.770 | 1.860 |

## Alternatives and architecture

- A 250 ms interpolated camera preserved the target camera but produced differing final path fingerprints. It was rejected for this exact-geometry contract.
- Progressive 256-edge batches preserved the exact paths and reduced the worst gap to about 650 ms, but median completion rose to about 2.63 s. Repeated React projection work and multiple paints made this unsuitable.
- Shared default SVG markers showed no reliable reduction in frame gaps. Per-edge style and undo behavior remain on the existing marker implementation.
- A worker could move more canonical geometry preparation off the main thread. It would leave the measured handle layout and DOM attachment on the main thread. The trace points to that destination work as the remaining critical path.
- The Chrome path-only substrate probe drew 1,594 actual route paths with 4,954 linear segments. Median results were svg 1.95 ms submission and 32.95 ms through two frames, and canvas 2.20 ms submission and 33.20 ms through two frames, and webgl 0.10 ms submission and 33.25 ms through two frames. The probe excluded markers, labels, editing and accessibility. A hybrid would need to preserve those behaviors and binary64 geometry while matching native hit-testing and focus. No end-to-end hybrid implementation was qualified.

React Flow owns interaction and viewport culling, and DiagramEngine owns the immutable native graph, exact route model, scoped browser lifecycle, persistence and export. The adopted staging uses React Flow's existing visibility and measurement. It does not require a duplicate hit-test or accessibility graph. The remaining headroom lies primarily in destination node/edge mounting and preserving interaction semantics across a possible alternative renderer.

| Alternative | Scope of comparison |
| --- | --- |
| React Flow | Installed end-to-end editor and retained interaction tests. Viewport culling is already in use. [Viewport and performance API](https://reactflow.dev/api-reference/react-flow) |
| Cytoscape.js | Documented Canvas graph renderer and published WebGL work. A graph-rendering alternative would still require parity for typed ports, editing and the native export model. [Renderer notes](https://blog.js.cytoscape.org/2025/01/13/webgl-preview/) |
| AntV X6 / G6 | Documented graph tooling and rendering choices. No matched editor comparison was run. [X6 graph tooling](https://x6.antv.vision/en/tutorial/basic/graph/) · [G6 rendering APIs](https://g6lite.antv.vision/en/docs/api) |
| JointJS | Documented viewport virtualization and JSON/SVG workflows. The documented low-detail rendering option illustrates a scale tradeoff that would need an exact-capability check here. [Performance](https://docs.jointjs.com/react/features/performance/) · [Export](https://docs.jointjs.com/react/features/export-and-import/) |
| GoJS / yFiles | Commercial diagramming libraries with documented Canvas/SVG or WebGL options. No commercial hands-on latency, licensing approval or parity result is claimed. [GoJS rendering](https://gojs.net/latest/learn/SVGContext) · [yFiles rendering](https://docs.yfiles.com/yfiles-html/dguide/html_canvas/) |
| ELK | Layout and routing algorithm toolkit already used for explicit layout. It does not replace the interactive editor or its native Save/Open and export paths. [ELK Layered](https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html) |

## Reliability, native values and interaction

The paired Chrome stress sessions each ran 2,048 retained browser API label edits across two live 5,000-node diagrams with overlapping IDs. They also exercised desktop/tablet/phone resize, theme changes, Undo/Redo, Save/Open, SVG export and 64 smaller mount/destroy cycles. All retired public handles refused and both original documents were recovered exactly. These scripted API edits complement actual pointer and keyboard tests.

baseline edit p95 was 10.0 ms in batch one and 6.2 ms in batch eight. baseline post-GC heap was 88.4 MB at start, 145.9 MB after editing and 92.3 MB after destroying the second mount and releasing the test's direct references. Listener counts were 1051 at start, 1190 after editing and 674 after teardown. Chrome reported 1 detached trees at the endpoint.

final edit p95 was 8.8 ms in batch one and 6.4 ms in batch eight. final post-GC heap was 89.1 MB at start, 146.7 MB after editing and 92.8 MB after destroying the second mount and releasing the test's direct references. Listener counts were 1051 at start, 1190 after editing and 674 after teardown. Chrome reported 1 detached trees at the endpoint.

A separate 48-cycle large mount/destroy replay held all retired handles, and every stale operation refused. baseline heap was 52.1 MB at start, 69.7 MB at cycle eight and 70.1 MB at cycle 48. final heap was 52.2 MB at start, 69.9 MB at cycle eight and 70.4 MB at cycle 48. Native records and the follow-up layout, interchange and SVG cycles remained exact. The owned Chrome process group produced 26 samples. Working set ranged from 886 to 1589 MB and private bytes from 666 to 1424 MB. These include browser children and two workloads. The earlier stress probe repeatedly queried detached objects and held the second low-level flow after destroy. The paired replay sampled detached trees once and released the test's direct flow and root references. Listener counts then matched at corresponding viewport widths, and both endpoints reported one empty detached DIV. Longer-term behavior remains unqualified.

58 installed Python tests, 14 R scripts and 10 JavaScript scripts passed. Eleven Python files, five shared assets and 52 R body/formal bindings matched the installed source. R, Python and Chrome verified the exact 10,000-node / 20,000-edge cap and refusal of the next edge. Sparse, dense, nested and hub authoring also passed in the two-phase checkpoint. Both installed languages preserved signed zero, positive zero, one ULP, the minimum positive subnormal, the maximum safe integer and an out-of-range literal string through native reconstruction and browser layout, styling, Undo/Redo, Save/Open and SVG/interchange companions. Actual PowerPoint opened both language outputs and retained four attached native connectors, 20 text objects and two groups when text, fill and group position were edited. Direct and official MCP authoring each used 23 top-level calls, retained the same native document and observed four intended refusals. Chrome keyboard and accessible-name cases passed in R and Python at 1,440, 768 and 390 pixels. NVDA was unavailable in the checked environment. Human screen-reader evidence remains open.

ReportIntelligence 5.2 `d344fce8f37f34aaa54c748948ff97524c023420` was tested read-only. The positive-zero control in both languages passed targeted editing, capture/restore, independent destroy/reopen, scoped print and explicit Fit after phone resize. An earlier probe observed a state mismatch. The successful replay waited for host frame opportunities. The separate negative-zero witness showed the host archive and embedded payload retain `-0.0`. Direct DiagramEngine mount and native Open preserve it. The pinned host's initial presentation, theme and capture each expose `+0`, while preserving the adjacent binary64 value. The owner must preserve exact numbers through the native copy and serialized document path.

## Engineering scores

These are scoped engineering assessments. The matched evidence does not establish independent Product-Ready 9+ or 10.

| Dimension | Score | Evidence and limitation |
| --- | ---: | --- |
| Scientific correctness | 9 | Exact standalone routes, typed endpoints and binary64 witnesses. Host ownership is scored separately. |
| Functional completeness | 8 | Supported editing, reader, layout, native persistence and export pass. Foreign-format support remains bounded. |
| Human usability | 7 | Real selection during draw and responsive keyboard editing. The viewport pause remains material. |
| Agent effectiveness | 8 | Direct and official MCP workflows retain the same native document. Independent productivity is unmeasured. |
| API coherence | 8 | Existing R, Python and browser operations use one document model. |
| Visual design | 8 | Installed browser captures retain labels, typed nodes and complete routes. Independent review is unavailable. |
| Performance | 8 | Matched dense completion below two seconds and improved drag p95. The worst gap remains over target. |
| Scalability | 8 | Exact 10,000/20,000 capacity, with measured dense and nested workloads. Larger envelopes are unqualified. |
| Reliability | 8 | Extended retained sessions, simultaneous mounts and cancellation checked. Multi-OS and substantially longer runs remain open. |
| Persistence | 9 | Native Save/Open, exact numeric bits, typed records and reconstruction. |
| Accessibility | 7 | Chrome keyboard and accessible name witnesses. Independent human screen-reader testing is unavailable. |
| R/Python parity | 9 | Both installed packages retain equivalent native operations and standalone precision. |
| Import/export fidelity | 8 | Native companions, vector SVG and editable Office, within the documented format subsets. |
| Integration readiness | 7 | The pinned host's rendering control passes. Exact signed zero still fails in the host's theme/capture path. |
| Competitive position | 7 | Actual rendering-substrate probe and documented alternatives. No matched commercial editor qualification. |
| Maintainability | 8 | Existing layout/renderer boundaries, deterministic queries and reproducible paired assets. |

## Freeze disposition

1. **Dense viewport responsiveness.** A 450 ms gap is still materially above the 100 ms target. Qualification requires a complete destination with every visible route, an exact camera and real input without a comparable blocking task.
2. **Downstream precision.** The ReportIntelligence owner needs to preserve signed zero through mount, theme, capture and restore. Re-run the same archived value witness with both host languages. Standalone DiagramEngine preserves it.
3. **Independent accessibility and deployment.** Human screen-reader workflows, multi-OS package and browser runs, and representative deployment transport remain unverified. Chrome's automated semantics, local memory series and loopback startup samples establish a narrower scope.

[Measurements and artifacts](maturity-3/measurements.json) · [Dense Fit screenshot](maturity-3/dense-fit.png) · [Phone keyboard screenshot](maturity-3/keyboard-phone.png)

## Reproduce

Use the baseline and installed runtime above. Build paired assets with the pinned npm lock, install R and Python in separate libraries and export the same native inputs through their public APIs. Serve `/baseline` and `/final` on loopback with the [timed server](final-closure-2/serve-timed.py). The browser drivers cover [Fit](../../tests/browser_maturity3_fit.js), [transition input and cancellation](../../tests/browser_maturity3_transition.js), [profile](../../tests/browser_maturity3_profile.js), [renderer probe](../../tests/browser_maturity3_render_probe.js), [extended editing](../../tests/browser_maturity3_session.js), [trusted startup input](../../tests/browser_maturity3_startup_input.js) and [precision](../../tests/browser_maturity3_precision.js). The 48-cycle replay uses six eight-mount batches of the [existing lifecycle driver](../../tests/browser_closure2_lifecycle.js). For full path comparison, run [the route comparison](../../tools/check_routes92.mjs) with the baseline source, prepared native fixture, output directory and `--all`. The pinned host witness uses the published [negative-zero driver](../../tests/browser_closure2_report52_precision.js) and [positive control](../../tests/browser_closure2_report52.js). The archived native payload supplies `-0.0`; direct DiagramEngine mount and Open preserve the sign, and the host theme/capture path loses it. A host copy must preserve native numbers, for example through `structuredClone` before an exact serialization path.
