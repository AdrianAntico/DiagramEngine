# DiagramEngine 9.1 engineering qualification

Private baseline `a2b3cfc9021968fa6c05dd14478414226966f84c`. Exact installed runtime `c18a3f4d50b32d15696f5ec912f5017355099491`, tree `0b96c7d25c1d27bc7d7ca7132d3ff82ae5911155`. The packages retain distribution version 8.0.0.

[Machine-readable measurements and fixture hashes](9.1-measurements.json).

## Editing at 5,000 nodes and 9,998 connections

| Foreground Chrome workload | 9.0 baseline | 9.1 candidate |
| --- | ---: | ---: |
| Label update through observed DOM commit, p95 | 72.1 ms | **8.6 ms** |
| Label update through two frame opportunities, p95 | 100.0 ms | **33.5 ms** |
| Properties Apply click to font-size DOM mutation, p95 | 428.6 ms | **8.1 ms** |
| Same Properties click through two frame opportunities, p95 | 441.1 ms | **29.4 ms** |
| Longest observed frame gap, one physical drag each | 333.4 ms | 316.7 ms |
| Post-GC JS heap after the label workload | 38.1 MB | 44.4 MB |

The label trial uses 30 timed updates after four warm-ups. The Properties trial uses 12 timed clicks after two warm-ups, so its nearest-rank p95 is the largest sample. Playwright filled the font-size field and used a trusted Apply click. The browser observed the style change on the actual node. Each workflow retained the mounted instance and exact companion records. The two-frame metric measures requested animation-frame opportunities. Display presentation and process RSS were outside this measurement.

The canvas subscribes to current native labels and styles while retaining its React Flow geometry projection. The Properties inspector commits changed fields, and canonical Save/Open and history remain authoritative. During a pointer gesture, routing reuses obstacle geometry and preserves moving endpoints. The canvas discloses that obstacle paths settle after the move. Each routing context caches at most one coordinate result per edge. A separate physical obstacle drag verified that the visible path settles on release and Undo restores the original path.

Chrome collected 1,822 trace events, including 36 input dispatches, 15 Layout, 33 Paint and 54 PrePaint events. The longest dispatch was a 264.9 ms mouseup. This identifies final drag settlement as a remaining bottleneck in the sampled case. Both drag samples completed the move and Undo, and both subsequent keyboard moves preserved companion records. The single pair does not establish general drag speed.

## Native graphs at 10,000 nodes

| Prepared case | Connections | Groups | Initially rendered edges | Open driver wall | Post-GC JS heap |
| --- | ---: | ---: | ---: | ---: | ---: |
| Sparse | 9,999 | 0 | 50 | 8.26 s | 62.6 MB |
| Dense | 19,998 | 0 | 156 | 9.26 s | 80.0 MB |
| Nested | 19,038 | 480 | 115 | 9.21 s | 78.6 MB |
| Hub, focused detail | 9,999 | 0 | 44 | 8.27 s | 45.5 MB |

Every case passed graphical search and focus, keyboard label edit, Undo, Redo, and native reopen on the same mounted instance. All nodes and connections remain in the document. An earlier installed full-detail hub run mounted all 9,999 edges, opened in 19.50 s, and retained 182.1 MB of post-GC heap. The final focused view passed **Show all connections** and revealed an individually omitted edge through search. A same-graph minimal React Flow 12.11.2 reference with standard viewport culling also mounted all 9,999 edges. Its driver wall time was 25.81 s and post-GC heap was 105.3 MB. Canvas dimensions, DOM styling, and app features differ, so these observations establish the hub rendering distinction rather than a product speed ranking.

![Installed high-degree detail with a connection located by exact identity](../images/hub-detail-91.png)

The native schema bounds 10,000 nodes and 20,000 edges. Browser and Python also cap native JSON length using their existing serializations. Maximum count and maximum payload are independent guards. The 25,000- and 50,000-node workloads remain outside the accepted contract. Cold open still takes seconds, and showing the full hub projection remains expensive.

## Installed runtime, precision and usability

- 53 Python tests, 14 R scripts, and 10 JavaScript programs passed. Source-to-install checks bound 11 Python files, five paired assets, and 50 R function bodies and signatures.
- Chrome verified retained node and caption projections, typed pointer connection and reconnection, keyboard edit and focus restoration at desktop, tablet and phone widths, phone Properties, and cancellable ELK layout.
- A 390-pixel Chrome viewport with touch input, approximately 2× device pixel ratio and reduced-motion preference successfully added a node. The Chrome accessibility tree exposed **Add node** as a button, and the touch edit preserved the companion records. The first harness assertion treated fractional device-pixel reporting as a failure. The follow-up verified the same interaction with a numeric tolerance. Live assistive technology and touch-only reconnection remain unqualified.
- The unfamiliar GUI agent performed ten actions to search, focus, edit, undo, redo and save the sparse 10,000-node document. There were no GUI action failures. The exported file preserved all 9,999 edge records, 10,001 signed zeros and 10,000 one-ULP values. CLI calls through Save totaled 23.112 s. The observed first-to-Save interval was 95.393 s. Those are separate timing boundaries and token use was unavailable.
- The independent installed R consumer opened the 10,000-node dense document, edited one label, saved it, and opened the result in a fresh process. All 19,998 edge records, both numeric sentinels, and the supplied integer/double types were exact for that fixture. Open took 6.58 s, Update 1.20 s, Save 15.33 s, and fresh-process Open 6.70 s.
- Python label-only updates now compute the native-size delta from the two JSON labels after validating and detaching the source. The matched 5,000-node prepared Polars benchmark measured 15.01 to 13.96 seconds for 20 label edits. R retains its exact-byte validation witness and caller isolation. No new batch API was introduced.
- Both installed scientific exports opened in PowerPoint and retained four attached connectors, 20 editable text objects, and two groups during native text, fill and group edits. The supported Mermaid, DOT and draw.io native-companion round trips passed. The official MCP stdio handshake and typed agent workflow passed.

## Reproduce

1. Run `tools/prepare_scale91.py <external-directory>` against the installed candidate and serve that directory under `/scale91`. Export the same native fixtures under `/qualified-scale` for the final candidate. `tests/browser_scale91.js` and `tests/browser_hub91.js` exercise large-graph editing and the full connection toggle.
2. Generate the frozen 5,000-node inputs with `tools/prepare_scale8.py` and `tools/prepare_edits9.py`. Open and export the dense native fixture with each installed package to `/baseline/5000-2.html` and `/qualified/5000-2.html`. Use `tests/browser_edit9.js` and `tests/browser_drag9.js` for their respective paths, or map their candidate path to the final install. `tests/browser_style91.js` uses the explicit qualified path. `tests/browser_trace91.js` captures the Chrome trace.
3. Use `tools/reference_hub91.mjs <hub.json> <external-directory>` with locked dependencies. Serve the result under `/reactflow-reference` and run `tests/browser_reference_hub91.js`.
4. Use `tools/qualify8.py` for the installed suites, `tests/agent_version9.py` and `tests/agent7.py` for official stdio, and `tools/verify_office7.py` for native Office verification. The 9.0 competitive evidence retains [its own source scope](TECHNICAL-DIAGRAMMING-9.0.md).

## Product assessment

The measured label and font-size workflows meet the 50 ms p95 target. Dense drag settlement, initial large-document opening, 25,000- and 50,000-node workloads, broader screen-reader and cross-platform behavior, and comparable commercial authoring effort remain open. Product-Ready 9+ and overall competitive superiority remain unestablished.
