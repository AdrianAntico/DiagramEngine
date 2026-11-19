# Reconstruct independently published flowcharts

The independent examples were published years before DiagramEngine. The local reader receives raster bytes and uses enclosed painted boundaries, visible shafts and direction markers. The maintained verifier checks the exact source digests. The original and reconstructed images stay with the external experiment under their source licenses.

| Reference | Published baseline `8d04429` | Candidate editable result |
| --- | --- | --- |
| Ilkant's April 2006 lamp flowchart | Reader withheld the image | Six native outlines, six exact labels, five exact directed relationships and four editable **Yes** and **No** labels. |
| Yourcelf's July 2013 consensus flow chart | Reader withheld the image | Eleven native outlines and ten exact labels. Windows OCR changed the capitalization of **Action Points**. The reader withheld the connectors. |
| Chris McKenna's content-decision process | Two rectangles and zero connectors | Seven editable shapes, including three flat-filled diamonds and two measured capsules. Six labels match exactly and the captured OCR splits Start into two words. The two decisions with the same label retain separate identities. |

The lamp result retains two diamonds and four rounded rectangles. Corner radius is estimated from the painted envelope and carried into both native variants. The five head outlines each contain an enclosed tapered light field with a clear physical tip and continuous shaft. Mirrored positives and negative controls cover reversed orientation, open wings, detached tips, crossings and flat ends. The consensus result retains two diamonds and nine rectangles. Its paths include arrowheads painted over receiving shapes or near shared strokes. The scoped relationship reader leaves those cases to review.

Headless Chrome verifies each editable variant, rendered captions, an in-place decision-label edit and Undo. Native label fitting caps estimated OCR text size against the measured outline and its padding. The saved native model matches generated Python and R. PowerPoint XML inspection verifies native diamond geometry and attachments at both ends of each recovered connector. Hollow head styling renders with the native filled triangle. Faithful and Redesign retain all recovered links. Redesign uses the five observed links to rank the lamp diagram, with the four caption review notes retained separately.

The content-decision process adds a low-contrast flat fill inside a transparent raster. The reader measures painted diamonds, ovals and broad horizontal capsules without requiring a strong stroke. The earlier reader recovered five outlines. The capsule profile checks both raster axes before tracing each accepted elliptical cap and flat rail as a 50-vertex native outline. Start and End retain different measured cap proportions. Stroke boundaries and typography are approximations. Windows OCR read the repeated question as two labels on different editable objects and split Start into **Sta rt** on the verified machine. Headless Chrome verifies the direct capsule label correction and Undo in Faithful and Redesign. The reference has branches and shared junctions without visible arrowheads. One headless connection is visible in the evidence, and the proposal withholds all connections for review. Editable PowerPoint geometry retains both sampled outlines. [Content decision process by Chris McKenna](https://commons.wikimedia.org/wiki/File:Contentdecisionprocess.svg)

Run the local verifier with the original lamp PNG and the Wikimedia Commons 960-pixel consensus raster.

```powershell
python tools/verify_independent_flowcharts.py EVIDENCE lamp.png consensus.png --content content.png
```

Reference credits. [LampFlowchart.png by Ilkant](https://commons.wikimedia.org/wiki/File:LampFlowchart.png) · [Consensus flow chart by Yourcelf](https://commons.wikimedia.org/wiki/File:Consensus_flow_chart.svg) · [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)

## Recover closed boxes in a hand-drawn sketch

Giulia Forsythe's 2012 Online Instructor flowchart is a hand-lettered, crowded reference with leaning boxes, arrows, side notes and painted figures. The installed `4f76d58` baseline refused the 960 × 720 Wikimedia raster because it found no supported outlines. The four-side fit recovered seven distinct closed boxes with editable native vertices. The two independent envelope overlaps ranged from 0.934 to 0.969. Open and irregular outlines were withheld. The fitted shapes do not participate in automatic attachment detection. [Original sketch and CC0 dedication](https://commons.wikimedia.org/wiki/File:Flowchart_(7542187548).jpg)

Windows OCR missed or misread the seven labels. The agent transcribed the visible text and added one independently inspected arrow from **Log in / Build your course** to **Import your old course**. The original image hash and raw OCR observations remain available for review. The other drawn arrows and associations were left unresolved.

The first 1,460 × 900 Chrome render of the corrected labels in their source geometry had six clipped labels. A separate native redesign enlarged and arranged the existing shapes, using their original normalized vertices and ports. The second actual render had zero clipped labels and a minimum fitted size of 18.84 px. The agent edited the **Publish** label in Chrome and verified exact Undo on the same diagram and React Flow instance. Generated R and Python rebuilt the same native file. PowerPoint inspection found seven editable polygon geometries and one connector with both attachments. The measured contrast check does not assess these polygon backings.

Run the qualified intake on the [Wikimedia 960-pixel raster](https://thumb.wikimedia.org/wikipedia/commons/thumb/2/26/Flowchart_%287542187548%29.jpg/960px-Flowchart_%287542187548%29.jpg). The verified SHA-256 is `4a7b96f0c0bcd4df4945e86dee757c60ebc36705762ad7b68f5381c82372429b`.

```python
from diagramengine import ReconstructRaster, Save

review = ReconstructRaster("instructors.jpg")
Save(review["document"], "instructor-outlines.diagram.json")
for region in review["observations"]["regions"]:
    print(region["id"], region.get("outline_fit"))
```
