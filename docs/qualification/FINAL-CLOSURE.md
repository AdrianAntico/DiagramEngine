# DiagramEngine final product closure

**Long-term freeze decision: not qualified.** The verified candidate addresses three material issues. The remaining dense camera repaint, recurring cold tail and qualification gaps preclude a confident 12–24 month freeze.

Baseline `76b318789f82bf58c036bef61275bb65a0b9869e`. Installed closure runtime `1d8820439f6dd15578563bbd91670b5b4739f7ef`, tree `cac3f839df5e9415d95147ae3ab19a27ce761e39`. The distribution version is 8.0.0. [Capability and comparison matrix](FINAL-CAPABILITIES.md) · [Sample-level evidence](final-measurements.json) · [9.4 baseline](TECHNICAL-DIAGRAMMING-9.4.md)

## Implemented fixes

1. Fit accumulates exact camera bounds without building a large box array or spreading it into function arguments. The same native paths and displaced captions contribute to those bounds. Route work yields to Chrome, and a superseding fit, authored edit, manual viewport action or destroy prevents stale application. Full Fit reuses bounds for the same native geometry and compatible settings.
2. Packed opening reserves an empty root and refuses a duplicate or concurrent direct mount. Destroy releases native state and replaces retained editor callbacks with disposed guards. The host still receives the original ID and revision on the destroy event.
3. ReportIntelligence 5.2’s installed Python host refused 9.4’s altered fragment markup. The closure restores the established synchronous mount form in R and Python. The R host also treated an internal style/script delimiter inside the guest bundle as the outer asset boundary. Both host packages now escape the internal delimiter in Assets. The report host was used from an authenticated read-only archive.

## Matched Chrome performance

| Seconds, median / nearest-rank p95 / worst | 9.4 | Closure |
| --- | ---: | ---: |
| First dense Fit completion | 9.31 / 11.31 / 11.31 | 6.11 / 6.17 / 6.17 |
| First dense Fit longest frame gap | 8.64 / 10.69 / 10.69 | 1.52 / 1.53 / 1.53 |
| Cold first physical selection | 1.64 / 1.77 / 1.77 | 1.59 / 5.41 / 5.41 |
| Repeat navigation first physical selection | 1.54 / 1.71 / 1.71 | 1.57 / 1.62 / 1.62 |

| Milliseconds, median / p95 / worst | 9.4 | Closure |
| --- | ---: | ---: |
| Dense drag through two frame opportunities | 39.35 / 43.30 / 49.00 | 38.50 / 40.40 / 41.90 |
| Repeated dense Fit completion at the same camera | 8731.90 / 9140.20 / 9140.20 | 0.10 / 0.20 / 0.20 |

Three first/repeat Fit pairs used the same 10,000-node graph and 19,998 edges, with an exact camera and unchanged native records. Fit completion includes viewport application and excludes subsequent display presentation. The instrumented closure repeat observed a maximum completed pre-apply frame gap of 116.7 ms and 1.60 s at or after camera application. Visible node DOM count expanded from 40 to 780. The authored minimum zoom was 0.15. The camera fits within that bound, so the full native graph can extend beyond the visible viewport. A stale Fit refused to move the camera after a targeted edit.

Startup uses four cache-disabled and five repeat-navigation samples per build. A closure cold sample took 5.41 s to select and 3.68 s to finish receiving the response. This repeats the class of 9.4’s slow cold observation. The test did not isolate a transport cause. Drag uses 30 physical measurements per build after four warm-ups. Two frame opportunities measure browser callbacks. Compositor presentation was outside the measurement.

9.4’s four-sample host medians were R Open 4.61 s and Save 6.25 s, Python Save 1.09 s and targeted geometry update 1.67 s. These are source-bound historical measurements. The new implementation affects browser lifecycle and the host HTML bootstrap. The native persistence and target-update functions were bound to the fresh installed packages. Current HTML export latency was not rerun end to end. The packed document remains about 2.84 MB on the matched Python fixture.

![Chrome camera fit of a supplied dense technical graph](final-evidence/dense-fit.png)

## Sustained use and lifecycle

| Post-GC Chrome JS heap in MB | Start | 30 labels | 60 labels | 90 labels | 120 labels | 150 labels | After reopen |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 9.4 | 50.8 | 55.4 | 56.2 | 56.6 | 56.8 | 56.9 | 55.4 |
| Closure | 49.4 | 54.1 | 54.8 | 55.1 | 55.4 | 55.5 | 54.0 |

Each 5,000-node session used 150 physical label edits, 50 drags, ten wheel zooms, five Undo/Redo pairs, five native saves and three reopens. The editor reached revision 223. The undo history stayed at 64 and cleared after reopen. Exact companion records survived. The baseline and final-asset sessions used the same fixture and hardware. The first closure session is also retained locally. Final HTML asset packaging was qualified with the authenticated report host.

| Post-GC heap with retired handles held, MB | Start | After four | After eight |
| --- | ---: | ---: | ---: |
| 9.4 | 50.9 | 157.7 | 249.1 |
| Closure | 50.8 | 68.1 | 68.3 |

The first cleanup still reached about 249 MB, similar to 9.4. The final cleanup lowered the eight-cycle result to about 68 MB. Teardown preserved host attributes, recorded the correct events and refused all eight stale handle operations. Some retained heap remains in this bounded workload. These observations do not identify all allocations, establish process RSS or prove long-running leak freedom.

## Installed verification and ecosystem handoff

- 58 Python tests, 14 R scripts and 10 JavaScript scripts passed from the fresh installed closure packages. The published runtime is identical to the installed runtime. The pinned npm build was recreated offline. The test machine used an AMD Ryzen Threadripper 3970X, Windows R 4.5.2, Python 3.12.6, Node 24.18.0 and existing dependencies. Polars 2.1.0, MCP 2.3.0, data.table 1.17.8, jsonlite 2.0.0 and htmltools 0.5.9 were present.
- Chrome verified responsive keyboard authoring from both hosts, phone editing, typed connections and reconnect, cancellation, retained projections, obstacle Undo, reader view, native SVG/PNG and the exact 10,000-node / 20,000-connection limit. Installed R and Python refused the next edge. The packed mount race refused a second claimant and preserved signed zero and the adjacent binary64 value.
- Installed host examples reconstructed equal native R/Python documents and six exact companion-backed imports. Office verified four attached editable connectors, 20 text objects and two groups per source language. [Native PowerPoint witness](final-evidence/scientific.pptx) · [Exact companion](final-evidence/scientific.diagram.json)
- ReportIntelligence 5.2 `d344fce8f37f34aaa54c748948ff97524c023420`, tree `9526c6c4e04d5f0e11b10b4aa8b78d1a86fbdb7d`, ran the restored public fragment in both installed host languages. The Chrome host probes checked independent same-ID mounts, targeted editing, capture/restore, two scoped print SVGs and phone overflow. [5.2 phone capture](final-evidence/report-phone.png) [Report host source](https://github.com/AdrianAntico/ReportIntelligence/commit/d344fce8f37f34aaa54c748948ff97524c023420)
- The matched authoring task completed with 23 instrumented top-level operations through direct Python and 23 official MCP calls. Both observed four intended refusals and no unexpected failures, produced equal native documents, reopened and exported editable PowerPoint. Parameter construction was excluded from direct-operation counting. No independent authoring time or token measurement is available.
- Chrome exposed the named keyboard context menu and Edit label action, and restored focus on Escape. A human screen-reader session, independent human trial, commercial hands-on usability and multi-OS freeze qualification remain unverified.

## Dimension assessment

These are scoped engineering scores on a 0–10 scale. A 9 requires strong demonstrated behavior within the stated scope. A 10 requires exceptional breadth and independent evidence. Serious gaps retain their own score.

| Dimension | Score | Supporting evidence and limit |
| --- | ---: | --- |
| Functional completeness | 8 | Core technical authoring, reader, routing, groups, ports and exports pass. Arbitrary foreign formats remain bounded. |
| Scientific correctness | 9 | Exact native identity, geometry, signed zero, adjacent binary64 and typed records in browser and both hosts. |
| Visual design | 8 | Native editable diagrams, styled technical compartments and responsive screenshots. Independent human review is unavailable. |
| Human usability | 7 | Real editing and navigation exercises, with a significant dense camera pause and no independent human acceptance. |
| Agent effectiveness | 8 | Matched public and MCP authoring outcomes and actionable refusal. Independent productivity remains unmeasured. |
| API coherence | 8 | Discoverable typed operations and consistent model. Some advanced host integration still depends on exact fragment markup. |
| Performance | 7 | Strong retained edits and repeat navigation, with 5.41 s cold tail and 1.60 s camera frame gap. |
| Scalability | 8 | Exact native 10,000/20,000 envelope, four browser workloads and focus controls. Larger use is unqualified. |
| Reliability | 8 | 223-revision sustained sessions and verified stale handle repair. Residual heap and much longer runs remain open. |
| Accessibility | 6 | Keyboard focus and Chrome accessibility semantics are available. Human screen-reader operation is unverified. |
| Persistence | 9 | Exact native reopen, Undo/Redo, bilingual reconstruction and published format invariants. |
| Import/export fidelity | 8 | Exact companions and editable Office proof. Foreign formats are explicitly bounded. |
| R/Python parity | 9 | Equivalent native documents, package suites, authored host pages and Office objects. |
| Competitive position | 7 | Earlier actual open-source references and primary commercial documentation. No direct current commercial comparison. |
| Integration readiness | 8 | The exact 5.2 R/Python host passes the scoped embedding workflows. Other host/runtime combinations remain unqualified. |
| Maintainability | 8 | One native model, pinned JS dependencies, source bindings and replay drivers. Clean multi-OS dependency reconstruction remains open. |

## Freeze disposition

**Material blockers.** Very dense Fit still incurs a long viewport-application frame gap. The cold tail recurred despite the faster typical startup. Human screen-reader and clean multi-OS dependency qualification are missing for a long freeze, and the measured mount workload still has residual heap. The 5.2 host is qualified at the pinned seam. Later independent host versions require their own verification.

**Accepted within the current scope.** The native envelope, authored minimum zoom, explicit layout and bounded routing, and the declared foreign interchange subset are documented. Larger graphs and a wider browser matrix were not qualified here.

**Outside scope.** Collaborative whiteboarding, VSDX and PowerPoint reverse import, executable process validation, unrestricted external documents and connected spreadsheet synchronization.

## Reproduce

Use the authenticated runtime archive and pinned npm lock. Build paired assets with `npm ci` and `npm run build`. Install the wheel and R package in separate libraries. Run `tools/qualify8.py`, package binding checks, and the installed [public agent task](../../tests/agent_final_public.py) beside `tests/agent7.py`. Export the preserved 9.4 fixtures from each package into `baseline` and `final` on loopback. Run `tests/browser_final_fit.js`, `tests/browser_final_lifecycle.js`, `tests/browser_final_session.js`, `tests/browser_open94.js`, and `tests/browser_drag92.js` in Chrome. For the host check, use the pinned 5.2 public export and the [report browser driver](../../tests/browser_final_report52.js). Fixture identities, samples and artifact hashes are in the evidence JSON.
