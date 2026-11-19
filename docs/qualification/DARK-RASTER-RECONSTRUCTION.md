# Dark-field raster reconstruction

The [offline reader](../IMAGE-RECONSTRUCTION.md) accepts a consistent dark perimeter with light strokes. It analyzes an inverted RGB copy so the existing rectangle, containment, directional stroke, crossing and caption checks can use a single polarity. Observation coordinates, source and rectified-image hashes, and reconstructed colors refer to the input. The optional `analysis` receipt identifies the inversion. Mixed perimeters and frames with insufficient bright evidence refuse this path.

Straight arrows rendered above the former crossing-probe size can now qualify when the pixels show a centered taper that returns to the same narrow shaft. The receipt reports the measured along-shaft extent as `arrowhead_lengths`, in evidence-end order. Extents are bounded to 33 pixels. Independent perpendicular strokes, detached wings and headless shafts do not qualify as directed links.

## Release-observability fixture

The maintained [Graphviz source](../../tests/fixtures/graphviz-release-observability-dark.dot) contains seven labeled regions, six directed relationships and one line without an arrow. The prior binary refused the unchanged dark PNG. The current installed reader recovered the seven exact OCR labels and six exact directed endpoint pairs. It preserved both color palettes, the exact box colors and the headless observation, and withheld the seventh relationship. Chrome verified edit and Undo on the retained instance. The native files reopen and regenerate through source. Open XML inspection found six native PowerPoint connectors with both endpoint attachments.

The verification repeated the same topology and OCR checks on a quality-90 JPEG with a small lateral luminance ramp. This is a compressed digital render. Real photographs, handwriting, rounded outlines and mixed light-on-dark and dark-on-light objects remain outside the verified scope. Focused tests also exercise a faint enclosing group, an interfering independent stroke near a wide arrowhead and a mixed perimeter.

Render the authored DOT fixture with Graphviz and pass its SVG to the [installed browser verification](../../tools/verify_raster_dark_fields.py).

```powershell
neato -Tsvg tests/fixtures/graphviz-release-observability-dark.dot -o release-observability-dark.svg
python tools/verify_raster_dark_fields.py OUTPUT_DIRECTORY release-observability-dark.svg
```
