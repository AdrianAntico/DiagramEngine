# DiagramEngine 9.3 engineering qualification

Baseline private main `7e62cdf6e5ae55ae1be692b5e61096e6b40d8e2d`. Installed runtime `fb818448d674c0deddf7a2651f971abf0af315ee`, tree `2ba42ce6002196527d4cf866daef43299c6f3630`. The distribution version remains 8.0.0. [Machine-readable results](9.3-measurements.json) · [9.2 qualification](TECHNICAL-DIAGRAMMING-9.2.md)

## Interaction and startup

| Matched Chrome workload | 9.2 | 9.3 |
| --- | ---: | ---: |
| Dense mouseup to DOM settlement, p95 | 96.0 ms | 43.2 ms |
| Dense mouseup through two frame opportunities, p95 | 107.2 ms | 52.6 ms |
| Warm 10,000-node first contentful paint | 1.09–1.10 s | 1.08–1.10 s |
| Warm 10,000-node complete React Flow projection observed | 3.24–3.31 s | 1.74–1.86 s |
| Warm 10,000-node first confirmed physical selection | 4.02–4.16 s | 1.86–1.93 s |
| Properties Apply to observed font-size DOM change, p95 | 7.3 ms | 11.4 ms |
| Retained label edit to observed DOM change, p95 | 8.0 ms | 7.3 ms |

The dense drag test used 12 measured physical gestures per build after two warm-ups. Nearest-rank p95 is the largest of those 12 samples. The paired Chrome traces captured a single physical mouseup of 104.6 ms and 52.0 ms, respectively. These are separate observations from the repeated DOM-settlement test. The frame metric measures two animation-frame opportunities. No compositor timing was measured. The Properties and label trials had 12 and 30 measured operations per build. The warm opening comparison has three baseline and two candidate observations. One cold candidate navigation completed the response at 4.19 s, first painted at 5.10 s and selected at 5.89 s. Startup validation and full projection still contain synchronous work.

Chrome CPU profiles and the installed React Flow source identified two avoidable costs. The full canvas mounted offscreen nodes to discover handle dimensions, and geometry-only route changes rebuilt the React Flow connection index. Native dimensions and derived port boxes now let React Flow cull offscreen nodes while keeping edges attached. The initial viewport still paints before the deferred full projection. Visible routes refresh through React context, independently of connection topology. The obstacle index updates affected tiles in native order and preserves cached paths only when their queries cannot be affected. Geometry edits reuse node order. A standalone reader opened from native JSON starts with the authored viewport.

## Scale and fidelity

The native limit stays at 10,000 nodes and 20,000 connections. Four installed browser fixtures passed search, focused edit, Undo/Redo and reopen with exact companion records, signed zero and adjacent binary64 values. The hub showed 44 focused connections initially and preserved all 9,999. A separate physical obstacle drag showed the moving preview, settled its actual SVG path and restored the original path on Undo. Dense and nested comparisons matched 427 route outputs exactly against the prior engine, including a nested group movement. Physical resize changed a 180 × 90 node to 240 × 130, retained its connection and restored the original geometry on Undo.

| Installed author fixture | Edges | Post-GC JavaScript heap |
| --- | ---: | ---: |
| Sparse | 9,999 | 64.1 MB |
| Dense | 19,998 | 80.7 MB |
| Nested | 19,038 | 75.1 MB |
| Hub | 9,999 | 47.1 MB |

Each heap reading is one Chrome observation. The label trial ended at 45.0 MB on the baseline and 46.7 MB on 9.3. No process RSS or long-session memory result is implied. Larger graphs were outside this qualification.

![Installed Chrome capture after finding and editing a distant node in the 10,000-node dense fixture](../images/diagram93-dense-focused.png)

## Native host performance

| Same 10,000-node document | 9.2 | 9.3 |
| --- | ---: | ---: |
| R Save | 11.04 s | 8.95 s |
| R Open / reopen | 6.16 / 6.27 s | 6.22 / 6.30 s |
| Python Save | 1.85 s | 1.72 s |
| Python Open / reopen | 1.34 / 1.35 s | 1.18 / 1.21 s |
| Python targeted geometry update, median of three | 3.48 s | 2.51 s |

Save and Open values are single elapsed samples. Each language produced byte-identical native output before and after. R streamlines encoding repeated records and scalar values while retaining exact binary64 formatting. Python reuses validated configuration records only when the values and scalar types match. Targeted geometry updates retain the prior target coordinates when omitted and avoid a second whole-graph copy. Native graph validation and caller detachment still apply. R Open showed no improvement.

## Installed verification

- 55 Python tests, 14 R scripts and 10 JavaScript scripts passed. The runtime binding checked 11 Python files, five shared assets and 50 R function bodies and formals. Python 3.12 and Windows R 4.5.2 used installed dependencies.
- Chrome keyboard focus and editing passed at 1440, 768 and 390 px from both installed language hosts. Large reader opening retained the same authored viewport at all three widths. Phone properties, emulated touch, typed connections and refusals, reconnect, layout cancellation, retained state and native Save/Open passed. No human screen-reader session was conducted.
- Installed R and Python produced equal native scientific documents and six exact companion-backed Mermaid, DOT and draw.io imports. Maintained code reconstruction tests passed. Office rendered both PowerPoint files and verified editable native text, fill, groups and four attached connectors per export.
- The maintained MCP workflow used 13 public tools through 23 real stdio calls, including four expected refusals. Save/Open and Python reconstruction preserved the supplied records. No fresh independent human or agent productivity assessment was conducted.

Reproduce the browser comparisons with `tests/browser_open92.js`, `tests/browser_drag92.js`, `tests/browser_style91.js`, `tests/browser_edit9.js`, `tests/browser_trace91.js` and `tests/browser_scale91.js`. Export the same prepared native documents from each installed build and serve the resulting pages on loopback. The measurements record the fixture hashes and candidate paths. Run `tools/qualify8.py`, `tools/check_routes92.mjs` and the `benchmark_persistence92` scripts for native qualification.

The sampled warm first selection and dense DOM settlement reached their targets. The two-frame drag and single traced mouseup exceeded 50 ms. Cold opening, R Open latency, larger graphs, and human accessibility remain outside a Product-Ready 9+ conclusion.
