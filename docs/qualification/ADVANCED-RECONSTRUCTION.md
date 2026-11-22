# Advanced reconstruction qualification

Baseline `c25e71a319adb177b6e2bb3ba8139f389abdd774`. This is a raster-only comparison against the installed offline reader. The cases contain no source code supplied to the reconstruction engine. The benchmark receives only frozen image bytes. Annotations are read by a separate evaluator.

## Reconstruction changes

- The initial source scene retains the image digest, coordinate frame, measured contours, OCR boxes, shaft and head evidence, endpoint candidates, and separately identified relationship hypotheses. Later crop confirmations extend the original observations. Unmeasured confidence remains unknown.
- Local contrast and two agreeing taper measurements can establish a directed link between observable panel walls. The receiver must be unique. A shaft that continues across an enclosure wall is insufficient evidence for attaching to the enclosure. The compact-card reader requires independently measured top, base, and side paint. It can recover a partly occluded upper rail from complementary fragments. A narrow straight or orthogonal shaft with actual wall contacts can also corroborate a small filled head at two color thresholds. Measured arrowheads use native marker sizing.
- When independent straight-shaft readers report the same directed connector, the engine retains the first edge ID and records the second observation as alternate evidence. Both same-side contacts must be within 0.55 source pixels and their stroke paint and width must agree. Separate parallel links retain their identities.
- The controller compiles once and applies one native transaction per trial. It can add a corroborated connection, smooth a measured route through its existing waypoints, adjust a corroborated caption, and align a group frame while preserving child positions. It retains stable object and connection identities and preserves named ports. It checks exact relationship occurrences before classifying residual direction disagreements.
- The feedback loop uses the production SVG renderer, regional pixel and contour comparisons, OCR and geometry, and protected connectivity. Exact duplicate renders skip another recognition pass. Unchanged node interiors can corroborate a previous matching OCR read. The issue history records affected native IDs, new and resolved discrepancies, elapsed phases, source evidence, and accepted or rejected trials.

## Reproduce

Use the installed package, a compatible local browser, and the [frozen image-only benchmark](../../tests/fixtures/reconstruction-benchmark/README.md). The matched portfolio uses four trials and a 20-second refinement target per case. Studio uses six trials and a 24-second target. Both preserve an initial editable native draft. The budget is cooperative between recognition and rendering operations.

The controller evaluates ranked local changes against the current best document. It uses both nearest-neighbor and Lanczos enlargement to confirm localized faint shafts before proposing a graph edit. Multi-edit beam search and learned ranking were outside this qualification.

The evidence from `--evidence` includes the original image, initial native document and render, each accepted render and native document, final output, scene observations, and the issue history. `results.json` reports endpoint and direction accuracy, source-pixel geometry, exact recognized text, group truth where surveyed, and visual error. The benchmark records peak Windows Python-worker memory. The browser runs in separate processes. A timing is one observed run. Small-fixture Wilson intervals are descriptive.

## Results

Measured rows are recorded below using final native documents. Counts on the private infographic and other unsurveyed inputs are output counts. Accuracy is reported only where the reference annotation supports it.

| Raster | Baseline | Revised initial | Revised final |
| --- | --- | --- | --- |
| Supplied dense infographic | 27 shapes, zero connections | 37 shapes, 11 directed connections | Same graph, all 27 previous shape IDs retained |
| Mermaid architecture | 0/5 exact directed connections | 2/5 exact, no extra connections | 2/5 exact, all three groups retained |
| Simple flowchart | Three recognized connections | Three | Three |
| Half-size flowchart | Zero initially, three after refinement | One | Three, with all four initial node IDs retained |
| Faint flowchart in a larger frame | Zero connections | One confirmed connection | All three connections, two restored by native transactions |
| Published Graphviz UML | 4/11 surveyed connections | Four predictions | 4/11 exact, 4/4 precision |
| Published Graphviz state machine | 5/14 surveyed connections | Five predictions | 5/14 exact, 5/5 precision |
| Authored dark telemetry | 1/8 exact, one extra connection | 3/8 exact, no extra connections | 3/8 exact, 3/3 precision |
| Authored specimen workflow | 0/6 exact | 1/6 exact, no extra connections | 1/6 exact, 1/1 precision |

The four-trial portfolio measured dense infographic RGB mean absolute error of 0.10805 before and 0.10451 after. The Mermaid case recovered two attachments. Its revised initial RGB error was 0.01658 and refinement reduced it to 0.01587. The baseline's RGB error was 0.01468. The four accepted Mermaid trials clarified both native connections, aligned a group frame and aligned an outline. The simple flowchart kept all three connections while four typography and marker trials reduced RGB error from 0.01661 to 0.01345 within the revised run.

The telemetry test matched eight of eleven annotated regions and six of the eight matching labels. It missed all three groups. The specimen matched all six regions and labels. Both authored images were frozen before candidate evaluation and later inspected to diagnose compact arrowhead and duplicate-trace failures. Their final results are regressions for those fixes. The independently sourced Mermaid, UML and state-machine images remain separately reported.

Earlier in development, the enlarged faint-flowchart case started with zero links. Local reinspection supplied all three. The third restoration was initially rejected when full-frame OCR changed on two untouched node interiors. Preserving corroborated readings from byte-identical interiors let it through. With the revised direct detector, the current initial draft already recognizes one link. The controller restores two, clarifies the first marker and adjusts one label. All four original node identities and their existing contents are retained. The packaged runtime accepted these four patches in 14.84 s.

The broader set produced editable drafts for 12 of 15 images. A blank raster, a photographed board without a supported closed outline, and the scanned World Dynamics reference were refused. Another photographed board and the ERD produced shapes with no confirmed links. These cases remain in the benchmark.

The four-trial dense infographic run took 22.50 s in the revised worker and 19.02 s in the baseline worker. Peak Windows Python working set was approximately 122 MiB revised and 104 MiB baseline. The renderer and OCR run in separate processes. The 11 relationships were already present in the initial draft. All four refinement proposals were rejected to preserve measured structure.

Installed R and Python reconstructed the native dense diagram from generated source. Structural inspection of its PowerPoint export verified 11 native connector elements with both attachments and editable text. Manual Office editing remains a separate check.

The installed Python wheel passed 131 reconstruction tests and 156 subtests using Windows OCR and headless Chrome. The Studio JavaScript suite passed all 49 tests.

## Limits

The evidence qualifies specific perception and incremental-editing improvements. Dense OCR and hierarchy remain incomplete. Faint crossings, overlapping contacts, photographs, and unsupported technical symbols require further work. Automatic split, merge, removal, and reassignment of uncertain objects remain outside the qualified patch set. Curve and caption corrections require matched source and rendered evidence. A native port can dominate a very short arrow at the original image scale.

The packaged checks exercise real Windows Electron controls in isolated, hidden windows. They cannot measure unaided human correction effort. Editable PowerPoint structure and source reconstruction can be checked independently of manual Office editing. Product-Ready 10 remains unqualified.
