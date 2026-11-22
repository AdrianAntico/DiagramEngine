# Structural reconstruction qualification

The baseline is private main at `3e3397b3fd6f573bc5d0f253f87aaa2026bdf92a`. Reconstruction runs on local raster bytes and OCR. The existing [15-case benchmark](../../tests/fixtures/reconstruction-benchmark/README.md) keeps its frozen inputs and annotations.

## Implementation

- Retained source evidence separates measured regions, OCR, strokes and attachments from candidate groups, segmentation, headings and ambiguous topology. Colored strands may cross multiple times after both traces and their four endpoints are independently measured. An unmarked monochrome crossing can record two visible paths and a competing junction interpretation without creating either relationship.
- Structural candidates update one native document. The transaction validates group ancestry, world geometry, typed identities, ports, endpoints and protected records. It supports explicit split, merge, removal, reassignment and coordinated connector substitutions. Automatic workers use only the operations for which they found independent raster evidence.
- Containment can add a whole nested enclosure branch in one transaction. The production SVG must paint the corresponding rails, the new native ancestry must match the source hypothesis and the original observed objects and links must survive verification.
- Automatic splitting requires two independently closed rims and a gutter that matches the exterior. Retirement requires independent surviving cards and absence of text, child or edge ownership on the spanning object. The painted result must independently expose both retained regions. Retirement also requires exact rendered pixels outside the local correction.
- An editable page heading requires agreement between full-frame and local OCR readings. A production render must reproduce its text near the original glyph bounds. The controller can accept a closer text outline when per-pixel RGB error rises slightly due to font substitution.
- Studio presents the first draft as editable. Later automatic updates rebase compatible native edits and the draft's Undo/Redo snapshots. A conflict retains the user's draft. Applying a reconstruction remains one project edit.

## Structural witnesses

| Witness | Initial interpretation | Verified correction |
| --- | --- | --- |
| Three faint nested enclosures | Four flat native rectangles | Three nested groups recovered in one trial, all four child identities retained |
| Two fused cards | One oversized rectangle and a separate card | Two independently measurable editable cards with their original gutter restored; the unrelated card is exact |
| Redundant spanning rail | Five native objects for four visible cards | Four original card identities and the existing directed connector survive; pixels outside the correction are identical |
| Colored routes with three crossings | Separate connectors unresolved | Two exact ordered, directed relations with measured bends and two endpoint attachments each |

The automatic divider currently handles a narrow rectangular case. Text, port contact, uncertain relationships, genuine enclosures and insufficient rail support can veto a correction. Recovered objects still appear in Studio review when their interpretation warrants it.

## Matched raster portfolio

The same 15 legacy images and four-trial, 20-second target produced 12 editable drafts. All 114 previously present node IDs and all 33 previous native edge records were retained exactly. The new run accepted 33 of 47 evaluated corrections. The photographed board without recognizable outlines, the scanned World Dynamics chart and the blank raster still refused.

The supplied dense infographic started at 37 shapes and 11 connections. The optimizer added the `ANALYTICS INTELLIGENCE` heading and the right-hand methodological compartment, reaching 39 shapes with all 11 directed connections and attachments unchanged. It rejected the larger process enclosure when a previously recognized card disappeared from the rendered measurements. Measured RGB error moved from 0.104511 to 0.104167.

| Dense infographic measurement | Prior main | Structural build |
| --- | ---: | ---: |
| Engine time to first draft | 4.75 s | 5.02 s |
| Total worker time | 22.50 s | 21.05 s |
| Peak Python worker working set | 121.84 MiB | 121.74 MiB |
| Accepted / rejected trials | 0 / 4 | 2 / 1 |

The candidate stopped at the cooperative time target after three trials. Browser and OCR process memory is separate. The reported times are individual observations.

## Independent frozen holdouts

Three additional rasters and their annotations were frozen before detector development and kept separate until the candidate was fixed. Earlier detections that matched source truth were preserved, including all 22 native node identities and all seven supported connections with exact endpoint and port records. The new cases verify preservation and refusal. Their structural recall did not increase.

| Holdout | Matched objects | Correct directed links | First draft, prior → new | Total worker, prior → new | Peak worker MiB, prior → new |
| --- | ---: | ---: | ---: | ---: | ---: |
| Harbor resilience architecture | 12/12 | 3/10 | 1.83 → 1.91 s | 16.02 → 12.94 s | 88.26 → 88.54 |
| Batch release workflow | 7/8 | 3/11 | 2.08 → 2.02 s | 8.94 → 9.11 s | 86.22 → 86.08 |
| Inventory scan surrogate | 3/6 | 1/6 | 1.91 → 2.03 s | 8.27 → 9.64 s | 77.98 → 79.91 |

Harbor retained all four groups and all 11 surveyed memberships. Batch recovered none of its five annotated connector captions. The scan surrogate's RGB error increased from 0.034692 to 0.035419. All seven predicted links across these three cases had correct directions and endpoints.

## Installed verification

The affected installed Python suite passed 154 tests and 156 subtests with local Windows OCR and headless Chrome. The updated benchmark harness separately passed seven tests and three subtests. The Studio JavaScript suite passed all 50 tests. The bundled R and Python packages use the same built browser runtime. Generated R and Python source reproduced the 39-node dense diagram exactly. Its PowerPoint archive contains 11 native connectors with both endpoint attachments and 80 editable text runs.

The packaged Windows Studio test pasted the nesting reference, reached the editable four-node draft in 3.39 s, and changed a node label before refinement finished. At 8.99 s the same mounted editor held three recovered groups and the user's label. Draft and project Undo/Redo retained the intended document. A fresh process reopened the saved result. Studio exported the edited label in SVG and exported three native groups and the edited text in PowerPoint. The comparison used a hidden Electron window and an isolated profile. The adopted diagram and both exports remain in the evidence directory.

## Reproduce

Use the installed Python package with local Windows OCR and headless Chrome. The [benchmark documentation](../../tests/fixtures/reconstruction-benchmark/README.md) specifies the fixed source bytes and evaluator. To reproduce a single case, use the [incremental reconstruction command](../INCREMENTAL-RECONSTRUCTION.md#inspect-or-reproduce-a-job) with `--evidence`. The evidence keeps initial and final native documents, original and rendered images, individual accepted candidates, a source scene and the issue trajectory. Keep private source images and captured projects outside the repository.

## Limits

General automatic merging, automatic rewiring of a disputed source connector, arbitrary nested outlines, and general text ownership reassignment remain unqualified. The typed transaction tests do not establish that the raster reader can infer those operations safely. External editing of the PowerPoint export and independent human acceptance are separate checks. Product-Ready 10 remains unqualified.
