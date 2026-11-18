# GPT‑6.2 DiagramEngine engineering challenge

Baseline commit `a6a3a18c410a43857933763b4de90a18ffd54295`, tree `94151d6efadea89315181827b5bd8719fb7aa3ee`. This is a combined candidate. GPT‑6.2 Astra implemented routing, reflow and Office changes and ran the frozen layout evaluation in a separate workstream. GPT‑6.2 Sol implemented Studio Find editing and integrated and verified the candidate. A model comparison would require a separate implementation against the same baseline and acceptance criteria.

| Workflow | Baseline | Candidate |
| --- | ---: | ---: |
| Crowded orthogonal exits, 24 variations | 64 physical segment intrusions | 0 |
| Enclosed staggered corridor | 1 physical intrusion | 0 |
| Development publication fixtures, 14 rendered views | 60 crossing points, 19 overlapping pairs | 50 crossing points, 10 overlapping pairs |
| Held-out publications, 3 workflows | 3 rendered outputs | All 3 pixel-identical to baseline |
| Actual Office stroke probes for two authored routes | 1 of 24 | 24 of 24 in R and Python |
| Studio Find, inspect and edit three typed objects | 19 actions | 16 actions |

## Diagram intelligence

Automatic orthogonal routing can shorten the straight lead at an obstructed port when there is space to turn outside the endpoint's padded boundary. The existing bounded search can also find a clear corridor when the inexpensive routes hit an obstacle. The four installed R/Python browser runs used the same source and verified the actual mounted SVG path. The crowded witness went from four intersections to zero at the same 498.20-unit rendered length. Its native document fields matched exactly apart from the viewport. Existing authored routes, port identities and routing cache behavior were checked separately. [Rendered comparisons and per-case measurements](routing/README.md)

Explicit slide reflow compares already clear candidates within a fitted-text margin of at most 0.5 px and 3%. Candidates must preserve the largest proposal's whole-pixel text level and improve crossings or overlapping channels without increasing the other count. Across the development set, seven views improved and seven kept the same counts. The largest decrease in actual fitted text was 0.354 px. In nine alternating paired warm model samples, median route calculation with context changed from 0.474 to 0.310 ms and median explicit reflow from 117.27 to 121.58 ms. These measurements cover the supplied fixtures and in-process work. [Route and publication replay](../../../tools/verify_gpt62_routing.py)

## Editable PowerPoint

Both writers now map representable two- and four-leg perpendicular-port paths to native bent connector presets and correct vertical transform direction. PowerPoint 16 rendered the candidate at all 24 authored sample locations and showed both arrows reaching their declared target. It also edited native group position, shape position, text, fill and font weight and reconnected an endpoint. Saved changes and the exact original native archive survived close/reopen and a separate PowerPoint process. The tested routes use side connection sites. Arbitrary port offsets, very long routes and browser-specific text wrapping still have the documented Office limits. [Actual Office captures, editable decks, and measurements](office/README.md)

## Studio authoring

The matched hidden Studio task starts by importing the same diagram. It finds and edits a numeric node ID, a string node ID with the same spelling, and a connection. **Edit properties** and **Ctrl/Cmd+Enter** open the existing inspector with its label field focused. The candidate retains the view during lookup and refuses ambiguous keyboard shortcuts. Undo/Redo, SVG export and a fresh application process reopening the saved project all passed. Toggling Night mode preserved the document's appearance. The action count covers the three lookups and edits. Mixed pointer and keyboard timing is retained in the receipt and does not support a speed comparison. [Matched driver](../../../studio/verify-find-edit.cjs) · [Receipts and published diagram](studio/README.md)

A second candidate walkthrough created a nine-node, eight-connection analytical pipeline from a blank project, added a branch, revised a label, applied slide layout and bulk typography, and saved. A fresh process reopened the exact diagram and exported native JSON and SVG. The minimum fitted label was 19.68 px in its 1080 × 608 publication. The receipt measures automated task execution. [Full task driver](../../../studio/verify-common-workflows.cjs) · [Actual rendered pipeline](studio/pipeline.png)

## Held-out comparison

A separate evaluator froze assay release, shipment settlement and fleet dispatch before examining candidate implementation. All three candidate publication captures match baseline. Graphviz 16.1.0 had fewer crossing pairs in settlement and dispatch and larger minimum fitted text for assay and settlement. DiagramEngine had larger minimum fitted text for dispatch and fewer measured caption-to-shape intersections in all three. Both preserved the declared labels and topology. Fresh-process native R/Python reconstruction passed on each DiagramEngine case. The comparison covers published geometry; the report also distinguishes the ordinary matched left-to-right layout from the publication workflow. [Frozen inputs, reproducible evaluation and nine actual captures](layout/README.md)

## Verification and remaining work

The combined package passed 50 targeted installed Python tests and seven subtests, 31 native R assertions plus the two native elbow export variants, 17 Studio tests, and focused JavaScript routing and reflow cases. The two optional LibreOffice cases were skipped. Windows R 4.5.2 and Python 3.12 reused installed dependencies. Office tests used a separately owned hidden process. Studio tests used isolated profiles and kept the running application untouched.

The manifest binds the files in this report and the installed runtime, stylesheet, schema and kernel to SHA-256 values. The packaged Studio assets match the installed R and Python assets for runtime and styles. [Artifact manifest](artifacts.json)

The independent layout cases still expose crossings and small fitted text. General collision-free routing, complete Office pixel parity, clean-machine installation, and independently timed professional authoring remain open. This evidence supports the measured changes and a reviewable challenge candidate. No separate model candidate or Product-Ready 10 qualification was run.
