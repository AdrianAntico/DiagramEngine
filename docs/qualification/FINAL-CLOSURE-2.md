# DiagramEngine Final Closure 2.0

**Long-term freeze not qualified.** The published candidate improves dense Fit, keyboard editing and diagram names. The remaining viewport pause, exact-number loss in the pinned report host, and the limits of accessibility and platform verification still matter for a 12–24-month freeze.

## Source and scope

- Comparison baseline `d0242bfa5df7b7a288e5d4616861a76d3a999521`, tree `a76ee92f7b272f7d8281f43ef622f9ae6b0d4c58`. [Previous qualification](FINAL-CLOSURE.md)
- Installed runtime source `4c4f9d3ba6728b3aa1bb5f997a00fc19d9458a6c`, tree `33284c8ce6447ae8d7ef4102edf4411883d75256`. The qualification publication adds evidence and test drivers. Paired runtime assets and native package code match the installed source.
- Windows 10 Pro, AMD Threadripper 3970X, R 4.5.2, Python 3.12 and Chrome on the same machine. Engine installs used isolated targets with existing dependencies. The public R/Python APIs, schema, package version and 10,000-node/20,000-edge limit are unchanged.

## Dense Fit

The Chrome CPU profile showed route queries and collision scoring when React Flow mounted newly visible edges, along with repeated whole-document validation for a camera-only change. Fit now prepares the destination routes using React Flow's own viewport, culling and handle geometry in cancellable slices. Canonical Fit bounds still use authored geometry and captions. The route-query cache stays bounded at 256 entries and follows recent regions. Camera changes validate the viewport, zoom limits and native size against the already validated graph.

A rejected trial attempted to reuse canonical Fit routes directly. The published renderer's visible paths attach to the outside of React Flow's handles. A diagnostic found 3,157 misses and no hits, with an observed three-pixel endpoint difference. The final implementation keeps the two geometries intact.

| Matched Chrome workload | Baseline | Candidate |
| --- | ---: | ---: |
| First Fit, median of three without input | 5.79 s | 4.21 s |
| First Fit, median of four with physical selection | 6.01 s | 4.31 s |
| Worst frame opportunity gap, four physical-selection runs | 1,683 ms | 917 ms |
| Worst frame opportunity gap, three no-input runs | 1,633 ms | 1,050 ms |

Physical selection completed before Fit in all eight matched runs. The final camera was `x=226.925, y=-2770.85, zoom=0.15` in both versions, with exact native records and identical path strings for all 1,594 rendered SVG edges in every run. The comparison includes the authored minimum zoom. One separately matched route check verified 270 routes before and after a targeted geometry edit. A superseding native edit cancelled pending Fit. Frame opportunities measure browser scheduling, and the viewport pause remains visible. [Chrome capture](final-closure-2/dense-fit.png)

A separate 30-drag replay measured two-frame median/p95/worst of 38.2/41.8/44.5 ms on baseline and 33.0/46.1/69.6 ms on the candidate. The candidate median improved and its measured tail increased.

## Startup

Twenty trials per version and cache mode, using actual first selection in an already running Chrome process. p95 uses nearest rank. SD is sample standard deviation. The standalone bundle is inline, so its transport and the document share one response. Packed-start, first mounted DOM, full projection and first contentful paint are separate observations. Packed-start to first mounted DOM includes inflate, decode, validation, React initialization and first projection.

| First confirmed selection | Baseline median / p95 / worst / SD | Candidate median / p95 / worst / SD |
| --- | ---: | ---: |
| Cache disabled | 1.520 / 1.581 / 5.259 / 0.837 s | 1.518 / 1.564 / 1.705 / 0.156 s |
| Warm repeat navigation | 1.522 / 1.779 / 1.842 / 0.307 s | 1.532 / 1.601 / 1.902 / 0.088 s |

In the 5.259 s baseline run, the server parsed the request at 1.52 ms and sent headers at 3,254.52 ms relative to browser navigation start. Chrome observed the first response byte at 3,255 ms. Response completion was 3,452 ms, packed start 3,505 ms and the first mounted DOM 4,182 ms. A preliminary run also showed a first-byte delay of 3,215 ms. The instrumented slow run locates the long delay in loopback request handling before product initialization. The underlying Windows file-server cause and its frequency under real hosting remain unknown. Typical startup changed little. The candidate's distribution cannot establish that future cold tails are gone.

## Long-session reliability

Both 5,000-node physical authoring runs reached revision 223 after 150 label edits, 50 drags, ten wheel zooms, five Undo/Redo pairs, five downloads and three reopens. Native companion records and the mounted flow were checked throughout. History stayed bounded at 64 and cleared after reopen. Post-GC JavaScript heap in the candidate was 51.8 MB at start, 57.8 MB after batch five and 56.4 MB after reopen. The corresponding baseline was 51.0, 57.1 and 55.6 MB.

Each version completed 32 mount/destroy cycles at 5,000 nodes with the retired handles deliberately held. All 32 stale operations refused in each version. Candidate post-GC heap went from 52.0 MB to 71.2 MB at cycle eight and 71.5 MB at cycle 32. The baseline went from 51.2 to 68.8 and 69.1 MB. One document remained, and listener counts stayed at 673 after cycle eight in both runs. A further 12 smaller layout, interchange, SVG and reopen cycles ended at 71.7 MB in the candidate. The 5,000-node fixture supplies the literal string `"-0"` in this test. Standalone numeric signed zero is tested separately. Eleven OS samples across both runs measured aggregate Chrome working set from 784 MB to 1,264 MB and private bytes from 587 MB to 1,085 MB. The last samples were 784 MB and 587 MB. These samples include browser child processes and show bounded behavior over this run only.

## Keyboard and accessibility

The published baseline let reverse Tab escape the label dialog and put focus on the document body on cancellation. The candidate wraps Tab in both directions and returns focus to the edited object after Save or Escape. Focusable React Flow nodes and connections get names from their native labels or typed identities. Label changes update those names without replacing the graph projection.

Installed R and Python passed keyboard-only context menu, label editing, cancel, save, focus restoration and dynamic accessible naming at 1,440, 768 and 390 pixels. The browser compared the typed numeric `1` and string `"1"`, signed zero, adjacent binary64 value and connection endpoints after the edit. Chrome accessibility semantics were tested. Human screen-reader operation and independent human acceptance are unverified. [Phone keyboard capture](final-closure-2/keyboard-phone.png)

## Installed packages and report host

- 58 installed Python tests, 14 installed R scripts and 10 JavaScript regression scripts passed. Eleven source/wheel/installed Python files, five shared assets and 52 R body/formal bindings matched. The installed R and Python engines both accepted 10,000 nodes and 20,000 edges and refused the next edge. Chrome accepted the same maximum, refused an additional edge without mutating the graph, and preserved both exact values. Installed sparse, dense, nested and hub diagrams each passed keyboard edit, Undo/Redo and reopen at 10,000 nodes.
- The direct and official MCP workflows each used 23 top-level calls, observed four intended refusals and produced the same native document. The installed suites cover exact R/Python reconstruction, typed connections, native persistence and companion interchange. These are builder-run checks.
- Actual PowerPoint opened both language outputs. Each had four attached native connectors, 20 text objects and two groups. Editing text, changing a fill and moving a group retained connector attachment. [Editable source witness from the previous closure](final-evidence/scientific.pptx)
- The installed ReportIntelligence 5.2 host is pinned to `d344fce8f37f34aaa54c748948ff97524c023420`, tree `9526c6c4e04d5f0e11b10b4aa8b78d1a86fbdb7d`. A separate positive-zero control passed deferred mount, targeted edit, capture/restore, scoped printing, independent destroy, fresh reopen and phone layout in both languages. Each produced two native print SVGs and 14 scoped references. Both 354-pixel phone canvases showed all three nodes after the container resized and an explicit Fit was applied. Ordinary resizing retains the camera. [Report control capture](final-closure-2/report-control-phone.png)
- **Exact signed zero remains an integration blocker.** Both hosts archived and embedded the supplied `-0.0`. The mounted diagrams exposed `+0` and preserved the adjacent binary64 value. Direct DiagramEngine mounting and native Open of the same report payload preserved the sign. Calling host Capture discarded it from the returned snapshot, and applying the host theme discarded it from the mounted document. ReportIntelligence's browser code clones native records through `JSON.parse(JSON.stringify(x))` during theme application and capture. The host must use a number-preserving native clone/serialization path. No ReportIntelligence production files changed.

[Raw samples, source and asset identities](final-closure-2/measurements.json)

## Evidence-based engineering scores

Scores are scoped judgments on a 0–10 scale. They are not independent certification. The previous report contains the full capability and competition inventory.

| Dimension | Score | Evidence and boundary |
| --- | ---: | --- |
| Functional completeness | 8 | Author, reader, explicit layout, typed connections and published interchange subsets. |
| Scientific correctness | 9 | Standalone native equality includes signed zero and the adjacent binary64 value. Host loss is scored separately. |
| Visual design | 8 | Actual technical diagrams and narrow editing screenshots. Independent visual acceptance is unavailable. |
| Human usability | 7 | Keyboard label workflow and sustained editing pass. Dense viewport application still pauses. |
| Accessibility | 7 | Accessible names and focus containment/restoration in Chrome. Human screen-reader tasks are unverified. |
| Agent effectiveness | 8 | Direct and MCP witnesses match, with actionable refusals. Independent productivity is unmeasured. |
| API coherence | 8 | Same public typed operations and canonical state. Host integration still needs a lossless bridge. |
| Performance | 7 | Faster exact Fit with a material viewport frame gap. Cold tail attribution is scoped to the loopback witness. |
| Scalability | 8 | Exact declared envelope and dense Chrome verification. Larger envelopes are unqualified. |
| Reliability | 8 | 223-revision authoring sessions and repeated native teardown. Longer and multi-OS behavior remain open. |
| Persistence | 9 | Installed Save/Open, Undo/Redo and exact standalone binary64 reconstruction. |
| Import/export fidelity | 8 | Native companions and editable PowerPoint. Foreign formats remain bounded. |
| R/Python parity | 9 | Both installed hosts pass the same native operations, keyboard checks and editable Office outputs. |
| Competitive position | 7 | Previous open-source cases and vendor documentation. No new commercial hands-on comparison. |
| Integration readiness | 7 | Actual pinned R/Python host with a reproduced signed-zero loss during browser handling. |
| Maintainability | 8 | One native model, pinned dependencies, source bindings and repeatable drivers. Clean multi-OS verification remains open. |

## Freeze blockers

1. **High — ReportIntelligence scientific precision.** The host owner needs to preserve signed zero through initial presentation, theme application, capture and restore. R and Python browser replays must compare sign bits and adjacent binary64 values from the same embedded archive.
2. **High for dense authoring — viewport pause.** The matched dense workload needs responsive final viewport application with every route and native value still present. A new measurement must include all visual work and actual input during the viewport change.
3. **Material qualification gaps — independent accessibility and environment coverage.** Complete human keyboard and screen-reader tasks on supported platforms and a longer independent memory/dependency replay. Separately repeat cold starts using representative deployment transport to establish the tail distribution.

## Reproduction

Install both engines from the pinned runtime source with paired assets. Use the preserved dense fixture prepared by [prepare_scale91.py](../../tools/prepare_scale91.py), matching the native payload between versions. Serve exported pages at `/baseline` and `/final` from the evidence directory with the [timed loopback server](final-closure-2/serve-timed.py). Run the [Fit](../../tests/browser_closure2_fit.js), [startup](../../tests/browser_closure2_startup.js), [lifecycle](../../tests/browser_closure2_lifecycle.js), [sustained editing](../../tests/browser_final_session.js) and [keyboard](../../tests/browser_closure2_keyboard.js) drivers in Chrome. Use the [public R](../../examples/report_compatibility5.R) and [Python](../../examples/report_compatibility5.py) examples against the pinned report host, with supplied `zero=-0.0` and adjacent binary64 metadata, component IDs `first-card` and `second-card` and method node ID `method`. Run the [signed-zero boundary probe](../../tests/browser_closure2_report52_precision.js) on `/report-final` and the [embedding control](../../tests/browser_closure2_report52.js) on `/report-control` with a separate positive-zero fixture. Run [qualify8.py](../../tools/qualify8.py) against the installed libraries. Raw evidence separates the controls and the previously failed attempts.
