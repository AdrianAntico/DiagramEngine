# Source review through editable delivery

The installed workflow now reads authored PDF navigation, reviews saved browser renders at their original pixel scale, and binds delivery to the exact native revision and PNG that were reviewed. The same review operations work for diagrams created from other source adapters or directly through the public API.

## Python Language Reference

The witness is the 204-page CPython 3.12.0 Language Reference. The outline uses PDF physical pages 11, 12, 13 and 16, preserving 11 bookmark records and nine authored parent-child relationships. A separate link view retains 15 internal annotations in six directed pairs. The views describe the document's authored navigation. They leave prose, images, and possible conceptual relationships for separate interpretation. [PDF source contract and pinned release](../PDF-NAVIGATION.md)

| Actual Chrome preview, 1600 × 900 | Smallest text | Labels with split words | Clipped, covered or low-contrast labels |
| --- | ---: | ---: | ---: |
| Source arrangement | 26.214 px | 0 | 0 |
| Top-down paper | 17.316 px | 0 | 0 |
| First ink proof | 33.508 px | 1 | 0 |
| Wider title cards | 21.053 px | 0 | 0 |
| Chapter lanes | 27.523 px | 0 | 0 |

The first dark preview split “Introduction” within the word. Widening the cards fixed the split. Independent visual review found that the top-down draft still positioned two lexical subtopics below the introduction. Chapter lanes uses left-to-right ranks to make the owning branch clear. Two paths below the shared Line structure trunk remain close at smaller display scales. The standalone artwork needs surrounding publication text to identify the document and its physical-page scope.

[First ink proof at full size](../images/pdf-review-first-ink.png) · [Selected Chapter lanes at full size](../images/pdf-review-chapter-lanes.png)

![Chapter lanes, a left-to-right diagram of the selected Python Language Reference bookmarks](../images/pdf-review-chapter-lanes.png)

The MCP client read the exact saved selected PNG and checked a 440 × 160 region pixel for pixel. A title change invalidated the reviewed revision. The successful delivery held nine hash-verified files. It carried the reviewed PNG and SVG, the editable native document, the reader, PowerPoint and its attachment manifest, R and Python source, and the original review. The Office file has nine native connectors with both endpoint attachments. Generated Python and installed R rebuilt the precise native document. In the installed headless Chrome author, a direct label edit followed by Undo and Redo preserved the original delivery. The edited draft saved and reopened separately.

The two published PNGs are unmodified browser outputs. The first has SHA-256 `4c5801cec412627dbf42034abfd5af34a9dfaa14b3bf6288d14d0bf90fdfe8bb`. Chapter lanes has SHA-256 `7154a1284d2a83f2554588c50f997beaef76dc97b44329c5dc75cbbdfb14c53d`.

From an installed package with the `agent`, `preview` and `pdf` extras and Chrome, use [the verification driver](../../tools/verify_reviewed_pdf_delivery.py).

```powershell
python tools/verify_reviewed_pdf_delivery.py prepare reference.pdf pdf-proof
python tools/verify_reviewed_pdf_delivery.py refine pdf-proof
python tools/verify_reviewed_pdf_delivery.py deliver pdf-proof/refined "Chapter lanes" --region 70 40 440 160
```

## Photographed player-analysis sketch

The existing reader refused an unevenly lit phone photograph of a drawn player-analysis workflow. The opt-in illumination pass kept the original source hash and source-pixel geometry and recovered three closed drawn boxes plus a polygon approximation of the database. Local OCR misread one label and left three unread. The automatic draft emitted zero connectors. An inspected draft corrected the cylinder and supplied one confirmed arrow; the unconfirmed strokes stayed unlinked. On an out-of-scope whiteboard photo without supported closed outlines, the reader still refused. Chrome rendered faithful and redesigned native drafts and verified a retained label edit with exact Undo. R and Python reconstructed the saved drafts, and the PowerPoint packages contained four native freeforms. [Original photograph by Foxcoon Industries, CC0](https://commons.wikimedia.org/wiki/File:Sketch_of_program_for_player_analysis_-_flow_chart.jpg) · [Reconstruction settings and refusal bounds](../IMAGE-RECONSTRUCTION.md)

A separate source-reviewed redesign used the visible ink to author ten native nodes and nine directed relationships. It kept rough source-pixel locations for the read boxes and arrowheads and kept the photograph digest. The first layout put the database rim through both input labels. The final design gives the labels room and uses separate named connectors at the two inputs to the merge step. Headless Chrome showed zero split, clipped or covered labels at 1600 × 900, with a 16.452 px minimum. The two cylinder labels required direct visual contrast review. The delivered PowerPoint contains nine attached native connectors. Installed R and Python reconstructed the same authored native document. The hand-drawn plots remain outside this view because the photo supplies no tabulated values. [Reviewed browser render](../images/reviewed-player-analysis.png) · [Reproduction driver](../../tools/verify_reviewed_photo_workflow.py)

## Captions on retained routes

On the five-package CRAN import view, the opt-in caption placement changed three offsets while preserving all ten connector paths, native positions and declaration metadata. At 1600 × 900, the fitted Chrome preview went from three distant captions to two. Its smallest text moved from 25.734 to 28.075 px because the new view box had less unused vertical space. Three crossing pairs remained. The existing conflict-only operation is the default. [Caption placement contract](../GRAPH-AUTHORING.md#review-and-refine-from-r-or-python)

## Qualification boundary

The repeatable drivers exercise the selected unfamiliar sources and publication sizes. They do not establish autonomous completion rates across repositories, photographs, or technical documents. Office evidence here comes from native object and connector inspection; manual PowerPoint editing, print and phone legibility need separate evidence. The roadmap retains its existing readiness assessments.
