# Raster reconstruction benchmark

The optimizer receives only image bytes. The evaluator compares its initial and final native documents to separate annotations. Each PNG is pinned by SHA-256 before a comparison. The same Python driver, raster bytes, and refinement budget should be used on each installed package.

## Cases

| Manifest | Input and attribution | Accuracy scope |
| --- | --- | --- |
| [Authored cases](authored-cases.json) | Two independently drawn raster witnesses frozen before candidate evaluation. The telemetry map contains nested groups, crossed routes, dark contrast, and decoration. The specimen workflow uses light ink, mixed shapes, and filled and open heads. [Drawing source](paint.py) | Exhaustive boxes, labels, shape classes, parents, and directed connections. |
| [Portable portfolio](portfolio-cases.json) | The maintained flowchart and half-size derivative, an ERD, official Graphviz and Mermaid examples, a supplied infographic, photographed boards, and a hand-drawn workflow. | Graphviz UML and state machine have pre-existing source-pixel anchors and known topology. Mermaid has exact boxes and groups derived from the published sample and its external SVG render. The remaining stress cases measure result availability, counts, and visual error. |
| [Structural holdouts](structural-cases.json) | Three original raster designs frozen before the structural candidate was shown any inputs. Harbor resilience has nested enclosures, Batch release has crossing and opposing routes with captions, and Specimen inventory is a shaded schema scan surrogate. [Drawing source](paint_structural.py) | Exhaustive surveyed objects, groups, immediate parents, directed edges, and caption ownership. Editorial headings, panel decoration, and technical field rows are outside the node truth. The generated scan surrogate does not qualify photographed or physically scanned inputs. |

The historical portfolio informs regression testing. The authored cases are small held-out technical examples. Human annotation or a verified source is still needed to score comprehensive accuracy for the photographs, hand-drawn workflow, and supplied infographic.

## Run

Use a Python interpreter with an installed DiagramEngine package, the reconstruction extras, and a local browser supported by the package. Keep output directories outside the source checkout. Each command processes cases sequentially and uses a new local evidence directory.

~~~powershell
& $python tools/verify_incremental_reconstruction.py $output tests/fixtures/reconstruction-benchmark/authored-cases.json --trials 4 --seconds 20 --revision $sourceCommit

& $python tools/verify_incremental_reconstruction.py $otherOutput tests/fixtures/reconstruction-benchmark/portfolio-cases.json --inputs $frozenInputs --case graphviz-uml --case state-machine --case mermaid-architecture --trials 4 --seconds 20 --revision $sourceCommit

& $python tools/verify_incremental_reconstruction.py $structuralOutput tests/fixtures/reconstruction-benchmark/structural-cases.json --trials 4 --seconds 20 --revision $sourceCommit
~~~

Supply the optional external raster files under the names in the portfolio manifest. The runner checks their bytes and reports missing or changed inputs separately. Source links for public references are listed in the manifest. The authored PNGs are committed to fix their pixel bytes across Pillow and font versions. To reproduce the drawing in a separate output directory, run the drawing source with that directory and a path to Arial Regular.

To reproduce the structural witnesses, run `paint_structural.py` with a new output directory and the folder containing Segoe UI and Consolas. Use the frozen PNGs for evaluation. Do not feed the manifests, drawing sources, or annotations to DiagramEngine's image reader. Once an implementation has used a witness to tune a rule, label later results for that witness as regression evidence.

## Read the measurements

- Geometry matching uses maximum-cardinality overlap at an intersection-over-union threshold of 0.35. The match is independent of OCR. Anchor-only historical surveys use top-left distance.
- Node precision and recall count each predicted and annotated region once. Text accuracy compares whitespace-normalized strings on matched objects. The report includes how many labels were annotated and compared.
- Endpoint accuracy ignores direction. Relationship precision and recall additionally require correct arrow direction. Reversing a bidirectional link leaves the same relationship. Explicitly ambiguous reference pairs are separate from scored edges. Wilson intervals are descriptive for individual small fixtures.
- Group membership uses matched child and parent identities. It is scored for cases with complete group annotations.
- Caption ownership requires exact normalized text on the scored attachment and direction. The preservation receipt checks geometry-matched truth objects for the same native IDs, and initially scored connectors for the same native IDs, endpoints, direction, and port identifiers. It counts duplicate predictions only up to the annotated number of relationships.
- RGB mean absolute error and one-pixel-tolerant luminance edge precision and recall use the source-sized production render with no post-alignment. This independent visual score is absent when the render and original have different sizes.
- Records retain worker elapsed time, accepted and rejected trials, stop reason, native identity retention, exact source digest, and installed Python module digests. The Windows peak working set measures the Python worker only. Chrome runs in separate processes. [Windows process memory counters](https://learn.microsoft.com/windows/win32/api/psapi/ns-psapi-process_memory_counters)
- First-draft engine time is source observation plus native compilation. This excludes browser paint, worker launch, and Studio transport. Total refinement time and worker wall time are separately reported.
- The evidence folder keeps originals, declared cases, observations, initial and final native documents, render images, optimization trajectories, and explicit refusals. Time and pixel measurements can vary with OCR, browser, and fonts. Human correction effort requires separately observed editing.
