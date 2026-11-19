# Image reconstruction evidence review

The [image review command](../IMAGE-RECONSTRUCTION.md#review-a-candidate-against-local-image-evidence) keeps the unaltered candidate, native validation result, and image-bound observations in separate fields. It emits a separate raster-grounded proposal and native previews. No correction is applied to an open project.

| Witness | Candidate before review | Grounded result |
| --- | --- | --- |
| Preserved 880 × 460 image and LLaVA 7B reply | Two of four expected labels. Four proposed boxes went outside the image, all three endpoint pairs remained unresolved, and native validation refused the unknown field. | Four exact labels and all three directed connections in faithful and redesigned documents, with exact native save/reopen. |
| New controlled image with a reverse arrow and headless line | One of two expected directed connections and two unsupported directed claims. | Both expected directed connections, zero unsupported directed connections, and a retained unresolved shaft observation. |

The comparisons used the same image bytes, with the image hash and candidate retained in each report. A local bounds and overlap check describes missing or shared box evidence. A straight-shaft witness describes the observable endpoint pair and arrowhead direction. It leaves unsupported positioning, absent strokes, and ambiguous matches open.

These tests measure diagnosis and recovery using the existing raster detector. Vision-model accuracy and arbitrary photographs, sketches, and curved routes remain unqualified. Seven prior reconstruction tests and three evidence review tests passed using installed Python on Windows, including local OCR.

Run the [installed tests](../../tests/test_image_review.py) independently or invoke the command with the supplied image and candidate:

```powershell
python -m diagramengine.vision review flowchart.png candidate.json reviewed.json
```
