# DiagramEngine foundation qualification

Verified on 2026-11-09 with Python 3.12, Windows R 4.5.2 and headed Chrome. Native packages were installed into isolated campaign libraries; existing R dependencies were reused. This is builder-directed verification plus two independent public-API consumers, not independent product certification or a cross-platform acceptance claim.

## Demonstrated capability

| Boundary | Actual verification |
|---|---|
| Public APIs | 24 public operations/configuration constructors; 11 typed configurations, 65 explicit fields; source/signature schema correspondence |
| Native Python | 19 installed unittest cases (including two optional Polars checks) covering identities, invalid inputs, targeted edits, rename/reconnect, deletion, cycles, ports, finite metadata, HTML payload escaping and readable reconstruction |
| Native R | 31 installed assertions including prepared data.table, typed IDs, exact ULP persistence, metadata object/array distinction, title updates and structured refusals |
| Browser model | Duplicate JSON key refusal, group/ungroup world-coordinate preservation, nested duplication, explicit layout and unsupported-operation refusal |
| Visual editing | Actual blank-canvas creation, native handle connection, point-and-click reconnection, native resizing, multi-selection, grouping, duplication, undo/redo, style/shape/label editing and pointer dragging |
| Responsive editor | 390/768/1280 widths at 500/800 heights; inspector Apply reachable, no document horizontal overflow, same editor instance |
| Retained updates | Same mount and native React Flow instance; same unaffected node DOM; exact companion document and selected typed ID; stale revision refused |
| Keyboard | Native ArrowRight commits a model revision; Undo restores geometry |
| Persistence | Native file input opens saved JSON; downloaded self-contained HTML reopens to exact document; no Shiny service required |
| Code parity | Python -> browser edits -> readable Python and R -> execution: every native property equal. Also blank creation -> both source languages. All-property fixture covers seven shapes, three relationship directions/routes, styles, ports, images, layout/editor/interaction/viewport records, Unicode, slashes, null, empty object/array and binary64 ULP |
| Export | Actual downloaded JSON, Python, R, HTML, SVG and PNG; corrected exported long-label wrapping visually inspected |
| Agent | One unfamiliar consumer constructed nested group g with numeric 1/string "1", exact supplied metadata, style override, targeted label edit, reconnect, Save/Open and both generated programs. Whole native JSON matched. A second R consumer independently used prepared data.table and preserved three exact supplied quantity strings, targeted edits and complete native JSON. Its strict R identical() checks identified integer/double storage changes across JSON; exact JSON and all.equal(tolerance=0) passed. Neither consumer performed a browser test; builder browser evidence is separate |

The all-property fixture verifies native values, not every possible parameter combination or a pixel-equivalence proof. Visual inspector controls were checked against the relevant schema fields; representative manual edits were exercised. SVG export shares native route utilities while static text/font rendering can differ from editor CSS.

## Bounded performance

One ordered local run, 1,000 nodes and 999 supplied relationships:

| Operation | Python | R |
|---|---:|---:|
| Construct nodes/edges/document | 0.136 s | 1.14 s |
| Standalone HTML export | 0.186 s | 7.21 s |
| 20 immutable host label updates | 3.521 s | 21.83 s |

Chrome's 20 targeted model/DOM updates took 2.222 s; first-visible-node navigation including automation took 1.232 s. The final actual label was observed, instance and unaffected DOM survived, and all untargeted native records remained exact. 1,000 node DOM records were observed at measurement. This is not an FPS, compositor, cold-start, superiority or general throughput claim. R host validation/serialization cost on large graphs remains a material performance limitation. The editor exposes native pan/zoom for navigation; 5,000-node validation limits are not a performance promise.

## First failures and corrections

The initial build caught a duplicate reconnect target property; endpoint edits now use source_id/target_id. A falsey Python dictionary bypassed typed parameters; fallbacks now check None explicitly. Package-context R data.table indexing extracted columns; column-wise row extraction fixed it. Initial static exports overflowed a long label; browser font measurement/wrapping/clipping corrected the actual SVG/PNG output. Unicode and slash code generation, nested empty objects and inspector duplicate metadata keys have explicit refusal/round-trip coverage.

Harness failures are preserved externally: missing initial library directory, blocked file protocol, selector quoting, CP1252 expected-literal damage, a BOM in the independent consumer's R harness, missing R dependency path and missing PyYAML for the skill validator. The skill validator passed with a campaign-local tooling dependency; it is not a product dependency. Locale startup warnings and a favicon 404 remain disclosed. No raw failure receipt was reconstructed.

## Remaining limits

- Editable PowerPoint export is not implemented. SVG/PNG are static; native JSON/code remain editable.
- Browser export supplies SVG/PNG; R/Python host Export supplies JSON/HTML/code and refuses unsupported host image requests with guidance.
- External HTTPS images remain external; PNG refuses them. Inline raster images are supported.
- Group bounds are authored and may need resizing after Arrange. Routing is not general obstacle avoidance or collision resolution.
- SVG and CSS text can differ with font fallback, long unbroken strings and browser wrapping. Native code reconstruction preserves the full text and styling.
- R large-graph validation/serialization is slower than the browser and Python workload above.
- Only Windows R 4.5.2, Python 3.12 and Chrome are qualified here. Touch-only connection editing, cross-browser/platform behavior and full accessibility certification remain unqualified.
- Signed-zero spelling in numeric JSON is not preserved by browser serialization; store precision-sensitive supplied scientific values as strings. DiagramEngine performs no scientific inference or workflow execution.
- Undo history is bounded/session-only; selection is ephemeral. Native document and viewport persist.
- Browser/Python bound serialized payload length; R native constructor uses count/depth guards. A host must permit executable bundled assets under its CSP.
- Optional MCP was evaluated and deferred: the existing typed APIs, Discover, skill and embedding contract provide direct targeted editing without another authority.

Reproduction uses examples/architecture.py or examples/architecture.R, tests/native.R, tests/test_native.py, tests/model.mjs and the maintained tests/browser_*.js drivers. Browser drivers run through playwright-cli with an external fixture/output directory. Runtime asset binding and final package records accompany this report. The repository README uses actual installed screenshots in docs/images, not concept images.

## Final package checks

The clean wheel installation passed all 19 Python tests; the clean R source-archive installation passed 31 native assertions. Standard R CMD check --no-manual --no-vignettes completed with Status: OK (0 errors, 0 warnings, 0 notes) under a supported C locale. Six Python source/wheel/install files, 37 R body/formal pairs and four paired browser assets matched. Four README programs executed successfully and local Markdown references were checked. [Phone-width editor capture](../history/3.0/images/editor-phone.png).

A separate hand-authored R ? actual manual label/geometry/style edit ? exported R/Python ? reconstruction cycle preserved the complete native document, numeric/string IDs and exact supplied metadata. A final native keyboard/security check verifies read-only shortcuts, duplicate metadata refusal, atomic failure and literal markup rendering. Prepared metadata columns now refuse unsupported scalar values and key conflicts rather than dropping or overwriting supplied data.

Classed R values are explicitly rejected under the plain-JSON contract. A preserved I("supplied") label reproduced Save producing a JSON array and subsequent Open refusal; the corrected constructor refuses it before serialization. Dates, units and integer64-style objects require explicit preparation as plain values or exact supplied strings. R integer/double storage changes across JSON are separately documented and do not change native numeric values.
