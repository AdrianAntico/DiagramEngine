# Reconstruct independently published flowcharts

The independent examples were published years before DiagramEngine. The local reader receives raster bytes and uses enclosed painted boundaries, visible shafts and direction markers. The maintained verifier checks the exact source digests. The original and reconstructed images stay with the external experiment under their source licenses.

| Reference | Published baseline `8d04429` | Candidate editable result |
| --- | --- | --- |
| Ilkant's April 2006 lamp flowchart | Reader withheld the image | Six native outlines, six exact labels, five exact directed relationships and four editable **Yes** and **No** labels. |
| Yourcelf's July 2013 consensus flow chart | Reader withheld the image | Eleven native outlines and ten exact labels. Windows OCR changed the capitalization of **Action Points**. The reader withheld the connectors. |
| Chris McKenna's content-decision process | Two rectangles and zero connectors | Five of seven editable shapes with exact labels, including three flat-filled diamonds. The two decisions with the same label retain separate identities. |

The lamp result retains two diamonds and four rounded rectangles. Corner radius is estimated from the painted envelope and carried into both native variants. The five head outlines each contain an enclosed tapered light field with a clear physical tip and continuous shaft. Mirrored positives and negative controls cover reversed orientation, open wings, detached tips, crossings and flat ends. The consensus result retains two diamonds and nine rectangles. Its paths include arrowheads painted over receiving shapes or near shared strokes. The scoped relationship reader leaves those cases to review.

Headless Chrome verifies each editable variant, rendered captions, an in-place decision-label edit and Undo. Native label fitting caps estimated OCR text size against the measured outline and its padding. The saved native model matches generated Python and R. PowerPoint XML inspection verifies native diamond geometry and attachments at both ends of each recovered connector. Hollow head styling renders with the native filled triangle. Faithful and Redesign retain all recovered links. Redesign uses the five observed links to rank the lamp diagram, with the four caption review notes retained separately.

The content-decision process adds a low-contrast flat fill inside a transparent raster. The reader measures painted diamond and oval envelopes without requiring a strong stroke. Exact retained content includes three pale decisions and their separately read text. Windows OCR read the repeated question as two labels on different editable objects. The two capsule terminators remain unsupported. The reference has branches and shared junctions without visible arrowheads, so the proposal withholds all connections and leaves direction to review. The captured decision fills render without an added border. Close inspection can still show a faint boundary on the source. [Content decision process by Chris McKenna](https://commons.wikimedia.org/wiki/File:Contentdecisionprocess.svg)

Run the local verifier with the original lamp PNG and the Wikimedia Commons 960-pixel consensus raster.

```powershell
python tools/verify_independent_flowcharts.py EVIDENCE lamp.png consensus.png --content content.png
```

Reference credits. [LampFlowchart.png by Ilkant](https://commons.wikimedia.org/wiki/File:LampFlowchart.png) · [Consensus flow chart by Yourcelf](https://commons.wikimedia.org/wiki/File:Consensus_flow_chart.svg) · [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)
