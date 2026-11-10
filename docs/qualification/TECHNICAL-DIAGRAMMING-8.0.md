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
