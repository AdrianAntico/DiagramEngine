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

## Reproduce

Generate the authored witness and comparison layout through the installed API. Then run the browser and publication witness with a new external folder.

```powershell
python examples/production-module-dependencies.py --output C:/evidence/authored.diagram.json
python -c "from diagramengine import Arrange, Open, Save; Save(Arrange(Open('C:/evidence/authored.diagram.json')), 'C:/evidence/existing-elk.diagram.json')"
python tools/verify_native_composition.py C:/evidence/authored.diagram.json C:/evidence/existing-elk.diagram.json C:/evidence/views
python tools/verify_overview_reader.py C:/evidence/views/overview-and-details.html C:/evidence/reader
```

`ArrangeForFrame` uses the bundled Node.js solver and native host text estimates. Studio measures browser fonts. The viewing frame guides the proposal. SVG, PDF printing and editable slide dimensions continue to use their respective export controls. A dense single frame can require zoom for a readable diagram.
