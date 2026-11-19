# Reconstruct independently published flowcharts

The independent examples were published years before DiagramEngine. The local reader receives raster bytes and uses enclosed painted boundaries, visible shafts and direction markers. The maintained verifier checks the exact source digests. The original and reconstructed images stay with the external experiment under their source licenses.

| Reference | Published baseline `8d04429` | Candidate editable result |
| --- | --- | --- |
| Ilkant's April 2006 lamp flowchart | Reader withheld the image | Six native outlines, six exact labels, five exact directed relationships and four editable **Yes** and **No** labels. |
| Yourcelf's July 2013 consensus flow chart | Reader withheld the image | Eleven native outlines and ten exact labels. Windows OCR changed the capitalization of **Action Points**. The reader withheld the connectors. |

The lamp result retains two diamonds and four rounded rectangles. Corner radius is estimated from the painted envelope and carried into both native variants. The five head outlines each contain an enclosed tapered light field with a clear physical tip and continuous shaft. Mirrored positives and negative controls cover reversed orientation, open wings, detached tips, crossings and flat ends. The consensus result retains two diamonds and nine rectangles. Its paths include arrowheads painted over receiving shapes or near shared strokes. The scoped relationship reader leaves those cases to review.

Headless Chrome verifies each editable variant, rendered captions, an in-place decision-label edit and Undo. Native label fitting caps estimated OCR text size against the measured outline and its padding. The saved native model matches generated Python and R. PowerPoint XML inspection verifies native diamond geometry and attachments at both ends of each recovered connector. Hollow head styling renders with the native filled triangle. Faithful and Redesign retain all recovered links. Redesign uses the five observed links to rank the lamp diagram, with the four caption review notes retained separately.

A third public content-decision reference remained at two detected rectangles and zero connectors. The two positive cases measure this geometry rule. Broader outline and topology coverage remains open. [Content decision process by Chris McKenna](https://commons.wikimedia.org/wiki/File:Contentdecisionprocess.svg)

Run the local verifier with the original lamp PNG and the Wikimedia Commons 960-pixel consensus raster.

```powershell
python tools/verify_independent_flowcharts.py EVIDENCE lamp.png consensus.png
```

Reference credits. [LampFlowchart.png by Ilkant](https://commons.wikimedia.org/wiki/File:LampFlowchart.png) · [Consensus flow chart by Yourcelf](https://commons.wikimedia.org/wiki/File:Consensus_flow_chart.svg) · [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)
