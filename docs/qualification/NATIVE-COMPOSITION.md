# Native composition and the production dependency diagram

`ArrangeForFrame` exposes Studio's frame-aware layout through installed R and Python. The default packs protected sections. Explicit reflow fits shape labels before placing the nested groups and can rebuild orthogonal routes. Applying a minimum font size before solving no longer rejects a diagram solely because enlargement would have overlapped the groups at their old locations. Layout decisions remain in native editable records.

```python
from diagramengine import ArrangeForFrame, Open, Save

source = Open("authored.diagram.json")
proposal = ArrangeForFrame(source, width=1440, height=900, reflow=True, minimum_font_size=20)
Save(proposal, "proposed.diagram.json")
```

```r
library(DiagramEngine)

source <- Open("authored.diagram.json")
proposal <- ArrangeForFrame(source, width = 1440, height = 900, reflow = TRUE, minimum_font_size = 20)
Save(proposal, "proposed-r.diagram.json")
```

The [production dependency witness](MODULE-DEPENDENCY-WITNESS.md) has 38 modules and 84 source-derived dependencies. Its three native groups include an outer repository group. The nested publication creates one overview, two directory details, one shared-schema detail, and the full exact native appendix. It counts the declared cross-section links on the overview. Each summary retains the original link identities, and each internal connector stays editable in its detail. The archive retains all original relationships. Direct dependencies determine the summary reading order when that ordering is acyclic. A separate [design example](../../examples/design-system.py) demonstrates a reusable paper and night visual system on the same saved geometry.

## Measured native output

The maintained driver opens installed HTML readers in headless Chrome, requests native SVG, and fits the same 1440 by 900 frame for each figure.

| Figure | Smallest fitted label | Assessed route crossing points |
| --- | ---: | ---: |
| Authored grouped grid | 12.77 px | 1,013 |
| Previously shipped ELK layered layout | 5.84 px | 269 |
| Frame reflow with a 20 px native font floor | 7.37 px | 292 |
| Nested overview | 21.60 px | 0 |

The complete dependency graph remains dense. Frame reflow improves text size relative to plain ELK, with extra crossings in this example. The authored grid fits larger text and has much more route interference. A larger route-review work budget did not change the proposed layout on this source. The interactive overview and detail pages are the readable publication for this witness. The directory details measured 14.98 and 15.24 px and can still require zoom for route tracing.

The five-page publication preserves 77 links in the detail pages and seven exact cross-section link identities behind two overview links. The final appendix carries all 84 native connections. The actual reader passed keyboard section navigation at 1080 and 390 px, back navigation, and exact native download. Packaged Studio wrote the editable deck and HTML companion, retained the canvas, protected an existing export, refused hidden layers, and kept the single-diagram default. PowerPoint structure checks confirmed editable connectors with both endpoints attached on all five pages.

Installed R and Python produced equal native frame proposals and exact reconstruction from each language's generated code. The integrated verification passed 27 Python tests and 13 subtests, installed R design and composition checks, and 28 Python and six paired R asset bindings. The OCR and local-model paths were outside this campaign.

## Reproduce

Generate the authored witness and comparison layout through the installed API. Then run the browser and publication witness with a new external folder.

```powershell
python examples/production-module-dependencies.py --output C:/evidence/authored.diagram.json
python -c "from diagramengine import Arrange, Open, Save; Save(Arrange(Open('C:/evidence/authored.diagram.json')), 'C:/evidence/existing-elk.diagram.json')"
python tools/verify_native_composition.py C:/evidence/authored.diagram.json C:/evidence/existing-elk.diagram.json C:/evidence/views
python tools/verify_overview_reader.py C:/evidence/views/overview-and-details.html C:/evidence/reader
```

`ArrangeForFrame` uses the bundled Node.js solver and native host text estimates. Studio measures browser fonts. The viewing frame guides the proposal. SVG, PDF printing and editable slide dimensions continue to use their respective export controls. A dense single frame can require zoom for a readable diagram.
