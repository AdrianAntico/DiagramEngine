# Studio continuous qualification

The machine-readable [Studio ledger](../../studio/qualification.json) holds all 16 readiness dimensions, evidence, open gaps and next experiments. This record starts at private main `6672d6a7bd5dc3ca81d49abf92e84bea97920ac5`. Readiness scores remain unchanged.

## Reconstruction on frozen references

The baseline and candidate used the same Python interpreter, installed packages, source hashes, headless Chrome and four-trial deterministic budget. The scoring instructions are in the [benchmark README](../../tests/fixtures/reconstruction-benchmark/README.md).

| Frozen image | Matched objects before → after | Exact directed links before → after | False directed links | Final edge recall before → after |
| --- | ---: | ---: | ---: | ---: |
| Batch release states | 7/8 → 8/8 | 3/11 → 6/11 | 0 | 31.35% → 39.74% |
| Specimen inventory scan surrogate | 3/6 → 6/6 | 1/6 → 4/6 | 0 | 20.34% → 40.17% |
| Harbor resilience | 12/12 → 12/12 | 9/10 → 9/10 | 0 | 70.37% → 70.37% |

Batch mixed-pigment wire cells had displaced real nodes. The resolver now uses measured boundary color and shaft continuation to separate those cases. Compact terminals near independently painted walls recover a short bent connection. Windows OCR word boxes are transformed from the deskewed coordinate frame back to source pixels. Batch exact labels rose from 4/8 to 8/8. Its visual edge precision fell from 84.97% to 79.73% while recall improved, and the rendered Released label still clips. The five remaining source-confirmed Batch links appear as hypotheses requiring review at same-paint crossings. They are absent from the independent precision calculation for saved native predictions.

Inventory now evaluates faint record frames alongside strict ones. All six first-line headings are correct. The unchanged exact-text score compares the entire editable block to the title-only annotation and remains 0/6. Some field underscores and key prefixes are mistranscribed. Two overlapping routes are still absent from the native graph. Its recovered boxes and all four initial links retained their identities and attachments through refinement. The shared prior Aliquot-to-Assay link also retained its initial native identity.

Against the annotations, the Batch lower bound on missing object, label and connection corrections dropped from 12 to 5. Inventory's lower bound on correcting table objects and adding links dropped from 8 to 2. This does not count actions for formatting, field transcription or reviewing ambiguous routes. No human correction time was measured. A changed Batch label preserved all connection attachments through native Save/Open and generated Python and bundled R reconstruction. Harbor remains a regression control and one known link remains missing.

## Readability and reliability

The [visual quality ledger](../../studio/QUALITY-LEDGER.md) preserves the paired joint-caption and fixed-frame pprof results, including the added layout time and small fitted labels that remain. A matched long-session harness can run keyboard selection, editing, Undo/Redo and save/reopen over 25–500 objects in a window held hidden. Rendering wait, model acknowledgment and process memory are reported separately.

On a 500-object, 481-connector project, the baseline completed 12 label-edit, Undo/Redo and save/reopen cycles with exact retained geometry and connections. In 15 repeated host-only Undo/Redo pairs, reusing the retained base and comparing the exact edits reduced median time from 507 to 366 ms and the slowest observed pair from 518 to 397 ms. History saves also reuse the hashes of shared snapshots within each save. Independent saved-state checks include stale history refusal, amended camera state and signed zero. The baseline renderer private working memory grew from 129 to 295 MiB over the 12 cycles. This observation includes retained history, cached rendering state and unreclaimed allocations. A longer matched run is needed to distinguish them.

```powershell
$env:DIAGRAMENGINE_PREVIEW_CHANNEL = 'chrome'
python tools/verify_incremental_reconstruction.py $evidence tests/fixtures/reconstruction-benchmark/structural-cases.json --case batch-release-states --case specimen-inventory-scan --case harbor-resilience --trials 4 --seconds 60
node studio/verify-large-navigation.cjs $installedStudio $evidence $frozenDiagram endurance 12
```
