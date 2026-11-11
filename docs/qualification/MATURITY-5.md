# DiagramEngine Engineering Maturity 5.0

**Disposition.** Dense Fit keeps the origin interactive while it prepares the destination and shows a complete graph on the first captured destination frame. Connection search can now bring either endpoint into readable view on a phone. The worst frame gap remains well above the 100 ms target. This checkpoint does not qualify for a long-term freeze.

## Source and execution

- Published baseline `30c83075430cc1268586abeed838b362929ef3e4`, tree `71f49a0e55e3c06a54236894c76d99ce5822be95`. [Maturity 4 evidence](MATURITY-4.md)
- Installed runtime source `75514b49a88deda30802fa4c8f3ac4be8aec2827`, tree `687e0a3cc0bd68cd240d3ad68a7d7b99065af91e`. Later documentation and test artifacts do not change package runtime bytes.
- Windows, Chrome 157, Python 3.12 and R 4.5.2. Fresh engine installs reused existing dependencies. The dense benchmark used the same packed 10,000-node, 19,998-connection native document in all pairs.
- [Raw observations, scopes and artifact hashes](maturity-5/measurements.json)

## Render the complete destination

The old transition applied the camera, temporarily withheld destination connections while React Flow measured handles, and mounted the connections afterward. The new transition uses small, hidden, inert batches of fixed node and handle boxes under the destination transform. It routes against those browser measurements while the original camera and interactive graph stay in place. The existing React Flow controlled projection receives the prepared handles and camera in the same commit. Normal live measurement remains authoritative. The graph model, route algorithm, editing store, identity, and SVG/PowerPoint export kernels remain unchanged.

A changed native document, mode, camera or canvas size cancels preparation before committing it. Probe elements are removed synchronously after each batch. A superseding edit leaves the old camera and edits the same instance. A focused canvas object that unmounts during a successful Fit hands focus back to the canvas if the user has not moved it elsewhere. If the node remains mounted, existing focus stays on it. The preparation status is visible on small screens and announces the pending view.

The first captured destination on the published renderer had 15 of 1,594 visible paths. The first captured candidate destination had all 1,594, and the corresponding first-frame path strings matched all final path strings. The final camera and path hash matched the baseline. A separately generated [installed R dense export](maturity-5/r-first-destination.png) matched the installed Python first and settled paths exactly. Scoped arrow references remained present. [Published first destination](maturity-5/before-first-destination.png) Â· [Candidate first destination](maturity-5/after-first-destination.png) Â· [Candidate settled](maturity-5/after-settled.png)

Trusted pointer and Tab input reached the live origin while it was still visible. The origin selection survived Fit. A real drag on the destination changed its native position, and Undo and Redo restored the exact observed positions on the same renderer. A superseding edit cancelled Fit before camera movement and preserved all connection records and signed zero. These are browser witnesses on the stated fixtures. They do not establish a compositor guarantee for every supported theme, browser and graph.

## Matched performance

Six alternating Chrome pairs, in milliseconds unless specified.

| Measure | Published Maturity 4 | Installed Maturity 5 |
| --- | ---: | ---: |
| Median camera application | 464 | 595 |
| Median Fit through two frame opportunities | 1.308 s | 1.160 s |
| Worst Fit through two frame opportunities | 1.400 s | 1.281 s |
| Median per-run maximum frame gap | 417 | 425 |
| Worst frame gap | 450 | 483 |

Time to move the camera increased because the original view remains live during preparation. The full destination settled sooner in this replay. The worst measured gap increased. Frame opportunities measure main-thread scheduling. Separate Chrome screencasts verify the actual composited output.

| Evaluated path | Result |
| --- | --- |
| Direct native commit with current projected handles | Complete first sampled destination, but 1,233 ms worst gap in the six-pair prototype. |
| Offscreen measurement with two exact-coordinate route caches | Reduced redraw work but still produced projected-to-measured route shifts. The later installed variant changed 1,578 first-frame path strings, with one paired coordinate shifting by up to 17.1 screen pixels. |
| Seeded native controlled handles | Exact first-to-settled paths in the dense witness. The prototype still did duplicate route preparation. |
| Identical marker reuse | Retained within each mount. Explicit style, size, direction, and theme precedence use the same existing SVG marker geometry. |
| Final single route preparation and native commit | Preserved the measured destination geometry, complete connections and interaction owner. Large DOM/SVG reconciliation, layout, paint and allocation still occupy one visible commit. |

In one diagnostic trace per source, layout event totals after camera application were 104 to 84 ms, paint was 100 to 90 ms, and minor GC was 59 to 37 ms. CPU samples and event totals are included in the raw record. They are diagnostics and may overlap. The pinned React Flow controlled node setter and DOM handle CSS are upgrade-sensitive surfaces. The maintained first-frame, cancellation, physical editing and marker tests cover that contract. A Canvas or WebGL interaction layer would need end-to-end evidence for native hit targets, focus, text and exact editability before it could replace these controls. No such complete replacement was qualified.

## Responsive exploration

On a wide diagram, use **Explore diagram content** or **Find in diagram**, search the connection label, then choose **Source** or **Target**. The result shows the supplied node label and typed identity. The two endpoints retain their original scientific relationship and geometry. Search and explicit focus provide readable detail even when an overview cannot show every label at the configured minimum zoom.

Chrome exercised both endpoints in 12 combinations across installed Python and R, author and reader, at 1440, 768 and 390 px. The phone runs used trusted touch. The desktop and tablet runs used keyboard activation and verified canvas focus. No horizontal document overflow was observed in those cases. At 390 px, the reader brought each endpoint fully into view at 1.88Ã—. The same engine and exact native records were retained, and the reader's authored viewport stayed intact. [Python phone view](maturity-5/endpoint-phone.png) Â· [R phone view](maturity-5/endpoint-phone-r.png)

## Capability and evidence boundaries

| Dimension | Current evidence and limitation |
| --- | --- |
| Scientific correctness | Installed binary64 and typed-identity tests, exact Chrome camera/path comparison, and edit/restore witnesses. No scientific quantities are inferred from a diagram. |
| Functional completeness | Existing process, hierarchy, grouped architecture and scientific flagships. Authoring, typed ports, routing, selection, layout and persistence use their established contracts. Dense viewport responsiveness remains open. |
| Visual design | Actual installed gallery and captured before/after frames, plus explicit/default marker scope and styling. Phone detail navigation complements authored wide layouts. No universal fit or collision guarantee. |
| Human usability and accessibility | Trusted input, keyboard focus, status and narrow touch navigation tested. Independent human and screen-reader assessment remains open. |
| API coherence, documentation and agents | R, Python, JavaScript and MCP public signatures are unchanged. README and AGENTS describe endpoint exploration. Installed examples and public bindings check correspondence. No unfamiliar-agent productivity measurement in this checkpoint. |
| Performance, scalability and reliability | Six paired Fit trials, trace diagnostics, the native 10,000-node/20,000-edge boundary and a sustained two-mount lifecycle. Frame gaps below 100 ms and cross-platform behavior remain unqualified. |
| Persistence, export, and R/Python parity | Installed suites, reconstruction, native Save/Open and literal values. PowerPoint was checked by maintained native structure tests, without a fresh Office UI qualification. |
| Integration readiness | Read-only replay against current verified ReportIntelligence `b2de9e1a52070a5608a7704e58278ec1b0d31f5b`. Both host languages retain negative zero and the adjacent value in the tested workflow. |
| Competitive position and maintainability | Four native renderer variants tested end to end for this Fit workload. Library adapter checks are scoped to one prepared architecture. [Prior wider comparison](MATURITY-3.md#alternatives-and-architecture). No commercial editor ranking. |

## Qualification detail

- Final installed verification passed 58 Python tests, 14 R scripts, 10 JavaScript scripts, 11 Python file bindings, 52 R body/formal bindings, and five paired assets. All six installed README examples ran, and 453 local references checked without broken links. The complete R/Python gallery ran eight installed programs and verified 24 reader renders plus author and selection cases. [Architecture desktop](maturity-5/architecture-desktop.png) ? [Process tablet](maturity-5/process-tablet.png) ? [Hierarchy phone](maturity-5/hierarchy-phone.png) ? [Scientific tablet](maturity-5/scientific-tablet.png)
- The browser numeric witness retained both zero signs, one ULP, the minimum subnormal, the maximum safe integer and a literal through theme, layout, Undo/Redo, three interchanges, SVG and native reopen. The exact 10,000-node, 20,000-connection browser witness refused the next connection.
- The sustained browser run made 4,096 edits across two retained 5,000-node mounts, cycled widths and themes, and restored the exact document. All 128 retired handles refused operations. At equivalent desktop samples from edit 1,024 through 4,096, the post-GC JS heap ranged from 145.90 to 146.23 MB and listeners stayed at 1,186. After companion destruction the heap was 92.36 MB, with one empty detached DIV. This scopes memory behavior to the tested session.
- The same prepared five-node, two-connection architecture supported physical drag and label edits in the installed DiagramEngine and the pinned JointJS, AntV X6 and Cytoscape adapters. DiagramEngine also reopened its edited native graph exactly. The AntV G6 adapter did not demonstrate physical drag in this replay. That result describes the adapter and fixture. The remaining reference tools were not tested as complete matched editors in this checkpoint. Timing and product ranking are withheld.

## Reproduction

Export the same dense native JSON from the baseline and candidate installed packages into `final/dense.html` and `native/dense.html`, then serve the two directories over loopback. Run [the first-frame driver](../../tests/browser_maturity5_continuity.js) with Playwright CLI against that server. Its CDP screencast is paired with browser readback of paths, camera, arrows and native records. The latency driver runs separately without screencast instrumentation. The wide endpoint fixture places numeric `1` at `(0, 40)` and string `"1"` at `(3800, 140)` with an explicitly supplied orthogonal connection. The R and Python browser tests export that fixture in reader and author modes.

## Freeze decision

Keep development open. The complete first frame is verified on the dense fixture, and the measured 483 ms tail is still material. The largest remaining opportunity is to make the native destination commit interruptible while preserving coherent, exact, live input. Phone endpoint navigation now works for a wide connection. Independent human, assistive-technology, broader platform, and full competitive qualification are still required. No independent Product-Ready score or Product-Ready 10 claim is assigned.
