# Offline incremental reconstruction qualification

## Implemented path

Paste or drop a reference in Diagram Studio, then choose **Convert image**. The worker streams the initial editable native diagram before refinement. It reuses one local headless browser and the production SVG renderer. Each accepted change comes from rendering and reanalyzing a localized native edit. The original image and project remain available. **Stop and edit draft** retains the best candidate already found, and **Use this diagram** applies it with Undo. [Interface, CLI and evidence contract](../INCREMENTAL-RECONSTRUCTION.md)

## Measured image-only cases

The Windows qualification used installed packages, production renders at identical source dimensions, and the same observer for source and rendered output. The cases below used raster inputs only. The expected structure of the Graphviz surveys was recorded before implementing the optimizer. The infographic was a development case. The photographs, hand-drawn workflow and technical stress cases have no exhaustive annotations. Native object counts in those cases measure usable draft output.

| Input | Initial native result | Refined result | Measured change |
| --- | --- | --- | --- |
| Clean flowchart | 4 labels, 3 correct directed links | 4 labels, 3 correct directed links | Normalized pixel MAE 0.01661 to 0.01321. Comparable mean arrowhead span error 9 to 0 px. Label footprint error 2.75 to 0.875 px-equivalent. |
| Half-size flowchart | 4 exact labels, 0 directed links | All 3 correct directed links with native attachments and the same 4 nodes | Rendered structured discrepancies 7 to 1. Normalized pixel MAE 0.02718 to 0.02652. |
| Graphviz UML | 9 surveyed regions, 4 of 11 expected endpoint and direction pairs | Same native identities and relationships | Rendered structured discrepancies 12 to 11. Normalized pixel MAE 0.04576 to 0.04404. |
| Graphviz state transitions | 9 surveyed regions, 8 exact numeric labels, 5 of 14 correct transitions | Same regions, labels and transitions | Rendered structured discrepancies 8 to 4. The initial recognition recall remained 5 of 14. |
| Mermaid nested architecture | 9 regions including 3 groups, 0 links | Same regions and groups | Outline error 0.50 to 0.17 px. Normalized pixel MAE 0.01656 to 0.01375. |
| Supplied dark infographic | 27 editable regions including 1 group, 0 links. The previously published reader refused the same bytes. | 27 regions, 0 links | Outline error 0.56 to 0.45 px in the final candidate. Most relationships and the visual complexity of the original remain unresolved. |
| Whiteboard photographs | One partial draft with 2 shapes and no links. A second photograph refused. | Same recognized shapes | Two outline corrections in the admitted case. |
| Hand-drawn workflow JPEG | 7 regions, 0 links | Same regions | Outline error 0.57 to 0.36 px. |
| Crowded Graphviz clusters | 12 regions including 2 groups, 1 link | Same native draft | Both trials rejected so the retained draft stayed intact. |
| Database diagram | 6 regions, 0 links | Same regions | Rendered structured discrepancies 5 to 4. |
| Scientific systems diagram and blank input | No supported closed outlines | Explicit refusal | Input retained in evidence. |

The error ledger measures agreement between the original observation and the native render. External annotations are required to measure what the original observer missed. Ordinary flowchart OCR remains local, and the partial technical results need human review.

The half-size flowchart recovered its three previously unconfirmed links through separate attached graph transactions. The accepted native diagram and source-sized PNG were identical in a matched comparison of repeated OCR and geometry-only rechecks. A single run per configuration measured 18.11 seconds with 13 OCR calls and 9.72 seconds with five calls. The additional near-text refusal guard kept all three links in its verification sample.

The final packaged worker took 10.0 seconds on the full-resolution flowchart, 17.3 seconds on the half-size flowchart, and 25.2 seconds on the infographic. Each used a budget of six trials. The preceding installed release ran the two Graphviz cases in 10.9 and 13.5 seconds and the Mermaid case in 13.7 seconds. These are observed wall times from one run per input. Studio displays the initial interpretation before the worker completes. The installed renderer uses one local browser at a time and limits feedback to two million working pixels and a bounded trial budget.

## Packaged workflow

Hidden Windows Electron verified a copied test bitmap, immediate reference preview, progressive conversion, native node and connector edits, Undo/Redo, saving, and exact reopening in a fresh process. The clipboard adapter used injected test data to preserve the workstation clipboard. Chromium verified actual file drop. A stopped conversion retained an editable draft, and the supplied dense image returned partial output while the existing project stayed intact. The workflow produced no modal prompts. Installed R and Python rebuilt both flowcharts with their retained native values. The half-size export has three PowerPoint connectors with both attachment records. PowerPoint evidence came from Open XML inspection. The final focused Python test run recorded 100 passes, three skips and 144 passing subtests. Studio's 39 Node tests passed.

This establishes a usable local workflow on supported images. K01 remains at 5/10 pending stronger relationship and text recall on dense technical diagrams, unambiguous recognition on real photographs and independently sourced scans, and independent human editing-effort measurements. The trials do not train or evaluate a learned controller.
