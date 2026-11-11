# DiagramEngine Engineering Maturity 4.0

**Disposition.** This checkpoint improves Fit preparation and keyboard exploration. The transition and phone-readability findings below still preclude a Product-Ready 10 claim or a 12–24 month development freeze.

## Source and method

- Baseline private main `b9ab41ed50dd73b90c5ec1c2c8b371227e0cf2b1`, tree `e1f1f724f70c1cf5da3be1034952d0e7c960a68f`. [Maturity 3 baseline](MATURITY-3.md)
- Installed package source `7e68dde6b113857aee516f40e7b28984e9a516e5`, tree `0a04276d50f7ff1967d7fb401b53aa1a87f5a038`. The final documentation commit adds no runtime change. The gallery and first matched timing replay used `319d6b5`. The final focused Chrome replay used `a440be0`, whose browser assets are byte-identical to the installed package source. The only subsequent runtime artifact changes were the paired Node kernels needed for a reproducible build.
- Local Windows, Chrome 157, Python 3.12 and R 4.5.2. The installed engine builds reused host dependencies. Browser inputs used trusted Chrome pointer and keyboard events. A frame opportunity reports browser scheduling, while the separate screencast provides a composited-frame witness.
- [Raw observations and verification](maturity-4/measurements.json)

## Fit, routing, and transition quality

The prior exact bounds proof still built and sorted two lists of obstacle-derived channels per route. The new proof first checks the inclusive envelope of the endpoints, stubs, base channels, and every eligible obstacle side. If the envelope is inside the already accumulated Fit bounds, any retained candidate is also inside. The exact channel ordering and original tighter proof still apply when the larger envelope cannot prove containment. Fit also reuses the measured renderer routing context when the native node and edge arrays are identical. React Flow still owns measurement, hit-testing, selection, and viewport projection.

Six alternating Chrome pairs used standalone exports from the exact installed package and the same packed 10,000-node, 19,998-edge document.

| Dense Fit metric | Maturity 3 | Maturity 4 installed source |
| --- | ---: | ---: |
| Time to apply camera, median | 634 ms | 458 ms |
| Completion through two frame opportunities, median | 1.457 s | 1.280 s |
| Completion through two frame opportunities, worst | 1.492 s | 1.615 s |
| Worst observed frame gap | 450 ms | 450 ms |

All pairs retained the exact camera and 1,594 visible SVG paths. Native records and metadata remained exact. The slower candidate outlier is included. The preliminary six pairs measured median completion of 1.487 to 1.297 s and worst gap of 450 to 417 ms. The final replay did not reproduce the worst-gap improvement. The baseline profile still showed substantial route scoring, React work, minor garbage collection, layout and paint after camera application. The 100 ms worst-gap target remains open.

On the final browser runtime, a trusted destination pointer selection and Tab were accepted during drawing. The renderer instance and selection survived. A superseding edit cancelled drawing and restored all 1,594 paths, with exact unchanged edge records and signed zero. The progress text is a live status visible at narrow widths. It reflects the existing real drawing stage.

The [intermediate Chrome frame](maturity-4/dense-drawing.png) shows the destination nodes and temporarily incomplete connections. The sampled initial stage had 15 paths. The [completed Chrome frame](maturity-4/dense-complete.png) and exact path inventory show the completed geometry. Temporary connection absence and the remaining frame gap fail the full transition-quality target. This checkpoint keeps the established single React Flow interaction and accessibility graph. Maturity 3's SVG/Canvas/WebGL comparisons remain substrate probes. A second renderer, composite editing layer, or offscreen interaction graph has not been qualified.

## Keyboard exploration and visual review

Activating a search result now transfers focus to the actual canvas node or connection after Fit. An intervening focus move or superseded selection wins. The explorer shows endpoint types, so a connection from number `1` to string `"1"` no longer reads as a self-loop.

- [Phone before endpoint formatting](maturity-4/explorer-before-phone.png) and [phone after](maturity-4/explorer-after-phone.png). The earlier published baseline separately timed out on the browser assertion for canvas focus.
- Installed Python and R author and reader modes passed trusted result activation at 1440, 768 and 390 px. Each run exercised both typed nodes and their connection. The tests checked accessible connection naming, same engine, exact node and edge records, reader persistence and document overflow.
- Eight existing bilingual flagship programs executed from installed packages. The browser gallery checked 24 reader renders, author canvases, and reader selections. Representative captures include [architecture at desktop](maturity-4/architecture-desktop.png), [architecture at phone](maturity-4/architecture-phone.png), and [scientific at tablet](maturity-4/scientific-tablet.png). The phone architecture overview is clipped at the configured minimum zoom and its labels remain too small for comfortable reading. Search, pan and focus provide navigation, while the geometry and minimum zoom contract remain explicit.
- No independent human or screen-reader acceptance was conducted. Trusted input, focus and accessible name checks are browser evidence.

## Capability and ownership audit

| Surface | Current implementation and observed boundary |
| --- | --- |
| Flowchart, process and semantic nodes | Installed process flagship exercised bounded BPMN and ordinary nodes. Existing API retains literal node content, connectors and validation. No executable workflow semantics. |
| Hierarchy, dependency and relationships | Installed hierarchy and architecture flagships exercised directed links, typed endpoints and nesting. Explicit Arrange is separate from Open. |
| Scientific and technical diagrams | Installed scientific flagships and numeric witnesses preserved exact supplied values. The 10,000-node, 20,000-edge browser boundary retained signed zero and one ULP and refused the next edge. |
| Routing, labels, groups and ports | Exact camera/path comparison, typed endpoint selection, cancellation and existing installed geometry tests. No universal collision avoidance or unchanged-geometry claim for explicit layout operations. |
| Editing, search and layout controls | Actual keyboard exploration, trusted transition selection and superseding edit. The maintained lifecycle also tests Undo/Redo and independent mounts. |
| Styling and responsive composition | Existing theme tokens remain authoritative. Wide, tablet and phone output inspected through current public author and reader examples. Dense transition and wide phone Fit remain open. |
| Persistence, interoperability and export | Existing Save/Open, reconstruction, SVG and bounded Mermaid/DOT/draw.io tests. The installed PowerPoint outputs were inspected structurally for shapes, text and attached native connectors. No fresh manual Office round-trip is inferred from that inspection. |
| Agent API and documentation | No change to public R, Python, JavaScript, or MCP signatures. README and AGENTS explain the focus workflow. The installed signature and package asset checks establish implementation correspondence, not unfamiliar-agent productivity. |
| ReportIntelligence | Its published `b2de9e1a52070a5608a7704e58278ec1b0d31f5b`, tree `fa6c8be3ba88d7d7f40692f9a68e978f37f970e0`, passed the prior R/Python signed-zero witness. Archived payload, direct mount, host initial state, native Open, host capture and theme retained signed zero and the adjacent binary64 value. This was a read-only host replay. |
| Competition | The [prior architecture comparison](MATURITY-3.md#alternatives-and-architecture) covers React Flow, Cytoscape.js, AntV X6/G6, JointJS, GoJS, yFiles and ELK at their tested or documented boundaries. No new matched full-editor comparison or superiority finding. |

## Qualification and remaining decisions

The installed suites passed 58 Python tests, 14 R scripts and 10 JavaScript scripts. Source bindings passed for 11 Python files, 52 R body/formal pairs and five shared assets. The 4,096-edit Chrome run used two simultaneous 5,000-node mounts and 128 additional smaller mounts. It cycled responsive widths, themes, Save/Open, Undo/Redo and exports. The exact original graph was restored and all 128 stale handles were refused. At equivalent desktop widths the post-GC JS heap was 146.35?146.57 MB from edits 1,024 through 4,096. Listener count remained 1,186 at those four samples. The heap was 92.58 MB after destroying the companion, with one empty detached DIV. These are browser-session results for one machine and workload.

See the [raw observations](maturity-4/measurements.json) for installed suite counts, source bindings, long-session samples, exact browser checks and first-run harness corrections. The first build checkpoint omitted regenerated host kernels from the staged file set. Both kernels were committed together and the final package bindings and installed native suites were replayed. Early R and JS suite attempts also omitted their fixture directory or ran from the wrong cwd. Their corrected runs used the existing fixture preparer and did not change assertions.

Engineering disposition by dimension:

- **Strong scoped evidence:** scientific correctness, R/Python parity, persistence, and supported import/export structure. The updated host witness closes the specific signed-zero blocker.
- **Partial evidence:** functional completeness, visual design, human usability, accessibility, agent effectiveness, API coherence, documentation, scalability, reliability, performance, integration readiness, competitive position, and maintainability. Automated checks cover specific operations and machines. Independent human and multi-OS evidence, new end-to-end competitive comparisons, and a visually continuous dense transition remain outstanding.

All six README programs executed against the installed source. The documentation verifier checked 439 local references and found no broken links. No independent Product-Ready score is assigned. The actionable blockers for a freeze are the incomplete dense transition, its worst frame gap, narrow wide-graph readability, and missing independent evidence. The canonical graph, numeric values, interaction owner and native export contract are unchanged.
