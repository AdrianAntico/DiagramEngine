# DiagramEngine 8.0 engineering report

## Source and publication

Verified runtime commit: `ab70c6662008accea5830028ba25d3515682e45b`
Tree: `b912f67eeef21191d867cfafef17d75df9998289`
Parent: `8c5c70b0dbb5274e92ef11679d5f49d1cbf90896`
Branch: `codex/technical-diagramming-8`

This report records the installed runtime checkpoint. The README links executable flagships and actual installed screenshots. Raw workstation runs and competitor artifacts are retained separately.

## Delivered

- Added a technical palette for eight existing semantic node kinds and context actions accessible by mouse and keyboard.
- Preserved numeric signed zero through the tested R, Python, browser, and native serialization and code generation paths. Hardened the JavaScript serializer against arrays with overridden behavior.
- Detached returned R records from caller-owned inputs while retaining structural validation.
- Reduced retained grid arrangement work for a selected subset. Large generated R programs now build their node and edge records in smaller statements.

## Installed tests and actual artifacts

- All 51 Python tests, 14 R scripts, and 10 JavaScript programs passed in the final runtime regression run.
- Source-specific browser runs recorded 24 responsive reader views, 48 palette-created nodes, and six context-action cases. The visual matrix predates the final menu resize/Tab and serializer changes.
- Ten frozen tasks were executed in R and Python with matching native diagram values and structure. The browser and agent witnesses exercised numeric signed zero and precision-sensitive values.
- Nine presentations were opened and exercised in native Office, with editable shapes, text, and attached connectors checked.
- The hosted diagrams.net workflow exercised native move, edit, undo, and redo on an illustrative hierarchy. Reimport recovered the edited geometry, labels, and connections. The host remapped IDs and discarded metadata.

## Measured performance

| Workload | Before | After |
| --- | ---: | ---: |
| R, 5,000 nodes, 20 host label edits | 34.50 s | 6.67 s |
| R, 5,000 nodes, standalone HTML export | 15.51 s | 6.44 s |
| R, 5,000 nodes, median construction | 4.86 s | 5.23 s |
| Browser, arrange 20 selected nodes in a 5,000-node graph | 930.6 ms | 566.9 ms |
| R, execute and save generated 1,000-node source, one matched run | exceeded 60 s bound | 2.937 s |

The independent R benchmark measured component checkpoint `1d6836a188e3a186e5b21ada0b3f96be57d34a93` with identical prepared inputs and matching scientific assertions. Construction medians use three samples. The browser measurement covers the observed DOM change, and a separate dense 5,000-node edit sample measured 233.4 ms median and 266.7 ms p95. Large edits and explicit arrangements still incur visible delays.

## Comparison and remaining limits

Matched cases exercised Mermaid and Graphviz rendering and physical drags in raw React Flow. Separate native library trials exercised JointJS, Cytoscape, X6, and GoJS on a small architecture case. G6 rendered successfully, while the repeated automated drag trial remained inconclusive. Commercial workflows, cross-platform performance, and accessibility were not comprehensively qualified. These results support the tested R/Python authoring and editable artifact workflows. An overall competitive ranking remains unverified.

PowerPoint wrapping and routing can differ from the browser. Dense phone views can require zoom or focused navigation. Host updates still serialize and copy diagram data. The benchmark does not measure compositor completion or process RSS.

[Gallery capture manifest](8.0-assets.json)

## Final runtime recheck

Runtime commit `04c016798807a1683ca23730a4e4556176632450`, tree `c126f80da25b7b89488f698bfe2f580380b8c488`. Installed from its Git archive with Python 3.12 and Windows R 4.5.2. The first R harness run omitted the host dependency library. The rerun bound the candidate and the existing dependencies explicitly. No test assertions changed for that recovery.

- 52 Python tests, 14 R scripts, and 10 JavaScript programs passed. Eleven Python source/wheel/installed files, five paired browser/kernel assets, and 50 R function bodies and signatures matched.
- In the final Chrome install, a pointer connection attached the named ports, incompatible and exhausted ports rejected new links, and reconnection kept the edge ID. At 390 pixels, keyboard access to Properties, a label edit, undo/redo, and reopening preserved geometry, metadata, and the mounted instance. The context menu passed six theme/width cases and stayed in view through a 1440-to-390 resize. Tab dismissed it without changing the diagram.
- Both final bilingual scientific exports opened and rendered in Microsoft PowerPoint. Each had four attached connectors, 20 editable text objects, and two groups. Editing text, changing a fill, and moving a group preserved the attachments.
- A final 5,000-node R recheck measured 6.69 s for 20 label updates, 6.24 s for HTML export, and 5.25 s median construction. The independent matched benchmark above remains the comparison baseline.
- The endpoint diagnostic now reports the affected edge, the source or target role, and the missing typed identity. This addresses a concrete recovery issue observed by an unfamiliar R consumer. R, Python, and JavaScript reject the same invalid references.

## Reproduce the checks

Run the drivers from the repository root with the installed candidate and existing declared dependencies. Keep generated fixtures, screenshots and results in an external directory.

1. Run `tools/qualify8.py --help` for the explicit Python and R executables, candidate libraries, and evidence directory. The driver runs the installed suites and records each process result.
2. Run `tools/build_flagships8.py --help` to execute all eight bilingual gallery programs, or run any linked gallery example with an output directory. Run `tools/verify_docs.py` to check image hashes and local links.
3. With the candidate Python package on the import path, run `python tools/prepare_tasks8.py <tasks>` and `node tools/compare8.mjs <reference-output> <tasks>` to regenerate the frozen task exports and direct Mermaid, Graphviz, and React Flow references. The first task argument is the output directory. Serve the output and run the maintained Chrome driver `tests/browser_references8.js` against it.
4. Run `python tools/prepare_scale8.py <scale>` followed by `Rscript tools/benchmark_host7.R <r-library> <scale> <results>` for the prepared R workload. The browser scale driver captures DOM latency, Chrome trace events, and post-GC JavaScript heap.
5. On Windows with PowerPoint and pywin32, `tools/verify_office7.py` accepts a manifest of `name`, `path` and `native` fields plus an output directory. It renders and edits the presentations, and checks connector attachments after moving groups.

## Product assessment

| Dimension | Established by this campaign | Remaining limit |
| --- | --- | --- |
| Human usability | Keyboard context actions, palette, phone Properties, undo and reopen | No matched human study |
| Visual quality | Four bilingual flagships and actual desktop, tablet, and phone captures | Dense overview text needs zoom or focus |
| Technical capability | Ten frozen tasks with typed ports, nested groups, and literal compartments | Domain notation is a bounded subset |
| Editing | Native pointer creation and reconnection, duplicate, edit, and undo | No matched full-editor interaction effort measurement |
| Layout and routing | Compound ELK, anchored arrangement, and bounded routing | Dense crossing and caption cases can need manual adjustment |
| Performance | Matched R workloads and observed browser DOM/heap | Dense edits and arrangements still incur visible delays |
| Interoperability | Mermaid, DOT, diagrams.net, SVG, and editable PowerPoint witnesses | Foreign edits may discard metadata and remap IDs |
| Scientific fidelity | Typed identities, signed zero, ULP-sensitive values, and exact supplied strings | Scope is the supported native representation |
| Agent effectiveness | Two unfamiliar public API and MCP trials | Tokens and comparable competitor agent effort were unavailable |
| API coherence | Shared named operations, typed configuration, and improved discovery/errors | Detailed constraints still require reference documentation |
| Persistence and export | Save/Open, executable bilingual reconstruction, native Office edits | PowerPoint text wrapping and connector paths can differ |
| Reliability | Installed suites, retained instances, and source-bound assets | Cross-platform and comprehensive accessibility remain unqualified |
| Competitive position | Matched subsets with accessible engines and a hosted diagrams.net editing case | No defensible overall ranking or Product-Ready 9+ qualification |
