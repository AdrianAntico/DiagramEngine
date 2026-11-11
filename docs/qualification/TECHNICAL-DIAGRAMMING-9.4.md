# DiagramEngine 9.4 engineering qualification

Private baseline `305067f5963e54a70673c50366ff432a61a38eb2`. Installed runtime `300d9f8faf2f8802089df73349312bb136629763`, tree `733f387b3742f355af754913667b5606d5269146`. The distribution version remains 8.0.0. [Raw samples and fixture identities](9.4-measurements.json) · [9.3 qualification](TECHNICAL-DIAGRAMMING-9.3.md)

## Chrome interaction

| Matched workload in ms, median / p95 / worst | 9.3 | 9.4 |
| --- | ---: | ---: |
| Dense drag to DOM settlement | 32.6 / 35.1 / 35.7 | 31.0 / 34.0 / 43.0 |
| Dense drag through two frame opportunities | 38.2 / 41.9 / 42.0 | 36.8 / 39.7 / 49.4 |
| Properties Apply to DOM change | 6.8 / 7.0 / 7.0 | 6.8 / 7.5 / 7.5 |
| Retained label edit to DOM change | 6.3 / 8.9 / 9.2 | 6.7 / 7.7 / 7.7 |

Each build ran 30 measured physical drags after four warm-ups, 12 physical Properties edits and 30 retained label edits. p95 uses nearest rank. Two requested frame opportunities include the DOM change and browser frame callbacks. They do not measure compositor presentation. Fresh 9.3 measurements are the comparison baseline. Chrome mouseup profiles identified route search and repeated obstacle queries after 9.3 had eliminated connection-index rebuilds. The new bounded query cache reuses identical ordered obstacle sets. Channel search keeps its existing order and result selection. Actual obstacle paths settled and reverted on Undo. The dense and nested comparison matched 427 prior route outputs, including group moves.

## Startup and standalone HTML

| 10,000 nodes, seconds, median / p95 / worst | 9.3 | 9.4 |
| --- | ---: | ---: |
| Cold first physical selection | 1.70 / 1.78 / 1.78 | 1.50 / 5.28 / 5.28 |
| Repeat navigation first physical selection | 1.74 / 1.81 / 1.81 | 1.54 / 1.75 / 1.75 |
| Cold response completion | 0.21 / 0.21 / 0.21 | 0.11 / 3.62 / 3.62 |
| Repeat navigation first contentful paint | 1.01 / 1.06 / 1.06 | 0.86 / 0.94 / 0.94 |

The cold series has four cache-disabled full-response trials per build. The repeat series has five cache-enabled trials per build after priming. The baseline still transferred its full HTML in the repeat series. Candidate repeat navigation reused the payload. Chrome process startup was outside both timers. The slowest 9.4 cold trial took 5.28 s to select, including 3.62 s to receive the response. The cold median improved while the measured cold tail worsened. No cause for that isolated response delay was established.

The 10,000-node Python standalone HTML went from 16.63 MB to 2.84 MB. Hosts pack the native JSON only for standalone exports of at least 256 KiB when the encoded payload is smaller. Embedded Render stays synchronous. Packed HTML uses the browser's built-in deflate decoder before the same native mount. It opens offline in qualified Chrome and refuses corrupt or oversized input without mounting a partial diagram. The file exposes the mounted instance once decoding and validation finish.

![Actual dense graph after search and keyboard editing](../images/diagram94-dense-focused.png)

[Actual packed diagram at 390 px](../images/diagram94-packed-phone.png)

## Native persistence

| Matched 10,000-node operation, median of four | 9.3 | 9.4 |
| --- | ---: | ---: |
| R Open | 6.30 s | 4.61 s |
| R Save | 8.49 s | 6.25 s |
| R Reopen | 6.29 s | 4.72 s |
| R Targeted geometry update | 5.79 s | 4.13 s |
| R Standalone HTML export | 14.71 s | 10.00 s |
| Python Open | 1.16 s | 1.02 s |
| Python Save | 1.75 s | 1.09 s |
| Python Reopen | 1.23 s | 1.06 s |
| Python Targeted geometry update | 2.54 s | 1.67 s |
| Python Standalone HTML export | 3.42 s | 1.12 s |

Each language produced byte-identical Save output between releases. R's profile identified repeated plain-data checks, record-name comparisons and per-string encoding. The same schema, identity and depth rules now use cheaper checks and an exact printable ASCII quoting path. Python validates and detaches plain native dictionaries in one walk, then checks the same model and payload bounds. Its standalone export reuses the already validated document. Targeted geometry edits retained companion records and precision. Raw sample durations are in the measurement file.

## Retained state and memory

| Post-GC Chrome JS heap in MB | Start | Batch 1 | Batch 2 | Batch 3 | After reopening |
| --- | ---: | ---: | ---: | ---: | ---: |
| 9.3 | 50.4 | 54.7 | 55.6 | 55.9 | 54.6 |
| 9.4 | 50.6 | 55.0 | 55.9 | 56.2 | 54.9 |

Each session applied 72 physical label edits and 18 drags on a 5,000-node diagram, six wheel zooms, three Undo/Redo pairs, three native downloads and two file reopens. The undo stack stopped at 64 and reset on reopen. Comparisons preserved the same mounted editor, companions and final label. These heap samples include retained application history and browser-side caches. Reopen clears history. The test cannot assign all residual bytes to particular allocations or establish long-term leak freedom. The four fully projected 10,000-node fixtures used 49.0–83.7 MB in single post-GC JS heap observations. Process RSS and longer-running behavior were outside this measurement.

## Installed verification and limits

- 56 Python tests, 14 R scripts and 10 JavaScript scripts passed. Source-to-install checks bound the Python wheel and shared assets and checked the R function bodies and formals. Qualification used Python 3.12, Windows R 4.5.2 and Chrome.
- Actual keyboard authoring from both installed hosts passed at 1440, 768 and 390 px. Packed author pages opened at phone width, and the dense reader kept its authored viewport. Chrome's accessibility tree exposed the named context menu and Edit label action, with focus restored after Escape. Emulated touch, typed connections, reconnect, cancellation and Undo/Redo passed. A human screen-reader session and independent human evaluation were unavailable.
- Sparse, dense, nested and hub graphs at 10,000 nodes retained exact native records, signed zero and adjacent binary64 values. Save/Open, bilingual code reconstruction, six companion-backed imports and editable Office exports passed. Both Office exports retained four attached native connectors through native text, fill and group edits. The maintained MCP authoring workflow used 13 tools over 23 actual stdio calls, including four expected refusals.
- The supported graph envelope remains 10,000 nodes and 20,000 connections. Larger workloads and other browsers were outside this qualification. Product-Ready 9+ and 10 remain unverified.

Reproduce with `tests/browser_open94.js`, `tests/browser_drag92.js`, `tests/browser_session94.js`, `tools/benchmark_persistence94.R`, `tools/benchmark_persistence94.py` and `tools/qualify8.py`. Serve identical prepared native fixtures exported from each installed package at `baseline/dense.html`, `final/dense.html` and the corresponding `5000-2.html` paths. The fixture hashes and sampled outcomes are in the machine-readable record.
