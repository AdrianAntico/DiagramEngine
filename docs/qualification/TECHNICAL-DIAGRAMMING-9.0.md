# DiagramEngine 9.0 engineering checkpoint

Baseline `71e17441f49fa5851de9a0655136e1d34219ee03`. Verified runtime `36fb1eac7de56e94fb3a6d4630c79aa6b32d19d3`. The R and Python distributions retain version 8.0.0 while broader 9.0 qualification continues.

## Editing and layout

- **Retained edits.** Label edits in the browser validate the text and its exact contribution to the native size limit. Pointer and keyboard moves validate changed coordinates. Both reuse the frozen topology, ports, and companion data. Undo and redo use the existing native store.
- **Focus.** Shift+F10 addresses the focused object. The baseline incorrectly opened the previously selected object when focus was on another node. Chrome verified the corrected label edit and restored focus at 1440, 768, and 390 pixels.
- **Cancellation.** The toolbar exposes **Cancel arrangement** while compound ELK work is running. Keyboard cancellation terminates the existing worker and restores focus to **Arrange**. The pending layout promise rejects. The mounted instance, document, revision, and history are preserved.
- **Host updates.** R resolves typed targets without formatting every identity. Python reuses the detached, validated graph for label edits, preserves the size guard, and skips the redundant graph copy and validation pass.
- **MCP identity.** Official stdio initialization now reports the installed distribution version. An independent agent found the stale 7.0.0 handshake while the package reported 8.0.0.

![Installed authoring after the focused-object label edit](../images/keyboard-focus-9-desktop.png)

Screenshot source `36fb1eac7de56e94fb3a6d4630c79aa6b32d19d3` (installed Chrome, 1440 pixels). SHA-256 `9f44284984056d552dadb8aa9950d5530ce85490eebf70a559fd50b6e6d8896a`.

## Measured performance

| Workload | Baseline | Candidate |
| --- | ---: | ---: |
| Node model p95, 5,000 nodes and 9,998 connections | 141.18 ms | 0.65 ms |
| Chrome p95 through DOM commit, same graph | 240.1 ms | 74.9 ms |
| Chrome p95 including two frame opportunities, same graph | 266.5 ms | 100.0 ms |
| Chrome post-GC JavaScript heap after edits, same graph | 39.11 MB | 38.10 MB |
| 20 Python host label edits, 5,000 nodes and 4,999 connections | 27.62 s | 14.65 s |
| 20 R host label edits, same graph | 6.43 s | 6.22 s |
| Python standalone HTML export, same graph | 1.44 s | 1.44 s |
| R standalone HTML export, same graph | 6.30 s | 6.63 s |

Browser matrix candidate `f0c972edb97650439c3c40a26cbe1f68973e9bfa`. There were 30 timed edits after four warm-ups per case, at 100, 1,000 and 5,000 nodes and two densities. Timings separate the synchronous update and real DOM commit from later frame opportunities. The heap is post-GC JavaScript heap. These metrics do not measure display presentation or process RSS. R and Python host figures are aggregate measurements using the same prepared data in separate installed processes. Construction and export timings did not improve consistently. The dense Chrome CPU profile still sampled React Flow subscriber comparison and viewport edge filtering.

The exact final runtime was rechecked on the dense 5,000-node fixture. Update-to-DOM-commit p95 was 241.6 to 67.3 ms, and p95 with two frame opportunities was 266.5 to 83.5 ms. In one foreground physical drag per build, the longest observed frame gap was 483.2 to 350.1 ms. Both drags and subsequent keyboard moves affected only the intended node. Undo restored the document. The single drag pair establishes residual stalls and correctness for the tested input, with no general drag performance claim.

## Independent agents and comparisons

Two unfamiliar agents independently completed the same typed-ID grouping, connection, targeted edit, expected refusal, save/reopen, and generated Python task. The native-discovery trial used 26 public calls and 12 more during replay in 3.582 seconds of script time. The README/AGENTS plus official MCP trial used 12 MCP tool calls in 5.067 seconds of script time, including the expected refusal. The trials have different call and elapsed-time boundaries, and tokens were unavailable. They establish successful workflows rather than comparative productivity. Both preserved signed-zero and ULP-sensitive bits, nested geometry, and declared relationships.

Three frozen tasks (architecture, scientific, and nested) rendered in the installed editor, Mermaid 12.3.0, and Graphviz 16.1.0. All supplied nodes, groups, and links were present. Raw React Flow 12.11.2 also supported a physical drag in each task. Those are bounded structure and interaction comparisons. Competitor layout differs, and neither the render times nor the action counts represent matched end-to-end authoring effort. The 8.0 framework and commercial witnesses remain separate source-specific evidence.

## Installed qualification

The final Windows R 4.5.2, Python 3.12, and JavaScript regression run passed 53 Python tests, 14 R scripts, and 10 JavaScript programs. Source-to-install checks bound 11 Python files, 5 paired assets, and 50 R function bodies and signatures. The optional MCP adapter passed the actual stdio handshake and typed workflow. The signed-zero, binary64, caller-isolation, import, and reconstruction tests remain in the installed suites.

The final bilingual scientific exports opened in Microsoft PowerPoint. In each presentation, native text and fill edits and a group move preserved four attached connectors, 20 editable text objects, and two groups. The same scientific native example round-tripped through the supported Mermaid, DOT, and draw.io native-companion paths. Foreign edits can discard native metadata. The 8.0 hosted diagrams.net edit evidence retains its original source scope.

## Reproduce

1. Run `tools/prepare_scale8.py` with the installed package to prepare the reference scale graphs, then pass that directory and an external output directory to `tools/prepare_edits9.py`. The latter records hashes for the exact six inputs.
2. Run `node tools/benchmark_edits9.mjs <baseline-worktree> <inputs> <results>` in the candidate worktree to measure the model only. The baseline must have its locked dependencies installed.
3. Use each installed Python package to open those inputs and export them as HTML. Serve the exports under `/baseline` and `/candidate` and run `tests/browser_edit9.js` in foreground Chrome. Use the same paths for `tests/browser_drag9.js`. `tests/browser_keyboard9.js` and `tests/browser_cancel9.js` use the annotated fixture paths in their drivers.
4. Use `tools/benchmark_host7.R` and `tools/benchmark_host7.py` against the same scale fixtures for installed host timings. `tools/qualify8.py` runs the installed suites and records each result. `tests/agent_version9.py` exercises the official stdio handshake.
5. Use `tools/prepare_tasks8.py`, `tools/compare8.mjs`, and `tests/browser_references8.js` to reproduce the direct references. Use `tools/verify_office7.py` with installed exports to verify editable objects and connectors in PowerPoint.

## Remaining qualification

The 5,000-node p95 target of 50 ms remains open. Ten thousand nodes exceed the current 5,000-node native limit. Larger document support, dense drag responsiveness, other platforms and assistive technologies, matched human effort, and comparable commercial editing and agent trials still require evidence. Product-Ready 9+ and overall competitive superiority remain unestablished.
