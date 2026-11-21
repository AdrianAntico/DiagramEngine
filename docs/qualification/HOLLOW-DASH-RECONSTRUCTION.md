# Compact hollow-headed dashed connectors

## Published raster case

The public Graphviz UML Class diagram shows a dashed relationship from the System record toward the I/O class record. The original 273 × 672 PNG gave seven editable regions and zero connections in installed DiagramEngine at `e6a48f30`. The previous dashed reader required a wider gap, more complete runs, and a filled terminal marker. In this image the open corridor is 37 pixels.

The same original now produces the seven regions and one editable connection from `node-102-301` to `node-111-189`. The source raster shows the pointed head against the I/O wall. Its enclosed triangular field measures five pixels. The shaft evidence lists four observed runs on x = 141, with half-open y intervals [272, 276), [280, 286), [289, 294), and [298, 301). A nearby line of text contributes a weak isolated speck, while both physical attachment pixels and all four shaft runs supply their own strong ink. [Source image and declaration](https://graphviz.org/Gallery/directed/UML_Class_diagram.html)

The detector fits the head cavity and repeated shaft separately. It checks two widening wings, a painted cap, color direction against the backing, period and length agreement, and two unique flat-side contacts. The bounds and measured runs are recorded in source coordinates. The draft preserves the dashed stroke, geometric direction, and named port positions. The observed hollow triangle is represented by the native open arrowhead and carries a review note. The draft leaves UML meaning for review.

## Reproduce

Save the original raster from the Graphviz gallery as `UML_Class_diagram.png` and run the installed package.

```python
from diagramengine import Export, ReconstructRaster, Save

result = ReconstructRaster("UML_Class_diagram.png")
edge = result["document"]["edges"][0]
assert (edge["source"], edge["target"]) == ("node-102-301", "node-111-189")
assert edge["EdgeStyleParams"]["dash"] == "dashed"
Save(result["document"], "uml-editable.diagram.json")
Export(result["document"], "uml-editable.html")
```

Exact native Save/Open and generated R and Python replay passed. Actual headless Chrome rendered the dashed connection and retained the mounted instance through a label edit and exact Undo. PowerPoint output carries a native dashed connector and both attachment records. Office verification was structural inspection of the exported slide.

## Qualification boundaries

- The public original gives **one of eleven** authored relationships. Some boxes and record labels remain unresolved or misread. Enlarging isolated title crops did not make the Windows OCR lettering reliable enough to adopt automatically.
- The larger browser raster from the SVG gallery still yields zero. It has a fully blank source-terminal row for this relationship. The reader requires contact and keeps this result unresolved.
- The two prior PlantUML references each retain their verified connector. The published Graphviz finite-automaton case retains all five previously recovered connections. The synthetic checks cover all four directions, nearby text, broken and open heads, diamonds, different paint, missing dashes, branches, intersections, and intervening outlines. [Installed raster tests](../../tests/test_raster_hollow_dashes.py)
