# Advanced visual composition

![The four installed Chrome compositions](images/reference-composition.png)

Build the four editable studies with [Python](../examples/reference-composition.py) or [R](../examples/reference-composition.R). Both programs use the same [prepared coordinates and style inputs](../examples/reference-composition.json) through public constructors. Each writes native diagrams, standalone HTML, editable PowerPoint, and generated source.

```sh
python examples/reference-composition.py output-python
Rscript examples/reference-composition.R output-r
```

## Reusable styles

Set `ThemeParams(mode=...)` to `holographic`, `glassmorphism`, `neon`, `hud`, `isometric`, `executive`, `scientific`, or `minimal-technical`. These palettes apply to the canvas, editor chrome, and default node and connector colors. Individual theme colors and shape styles override them. The same choices appear in the diagram inspector.

Use `NodeStyleParams` for solid or two- and three-stop linear fills. `fill_end` enables the gradient. `fill_middle` adds the intermediate stop at `fill_middle_position`. Its opacity is the mean of the two endpoint opacities. `fill_angle=0` runs left to right. Use `fill_opacity` to keep label and border opacity independent from the fill. `glow_color` and a nonzero `glow_radius` enable the node or connector glow. An active glow replaces the ordinary shadow in SVG and PowerPoint.

```python
from diagramengine import Diagram, Node, NodeStyleParams, ThemeParams

diagram = Diagram(
    [Node("signal", "Signal processing", NodeStyleParams=NodeStyleParams(
        fill="#182B56", fill_middle="#284A76", fill_end="#112140",
        fill_opacity=.75, fill_end_opacity=.92,
        glow_color="#6BE8FF", glow_radius=8,
    ))],
    ThemeParams=ThemeParams(mode="holographic"),
)
```

```r
library(DiagramEngine)

diagram <- Diagram(
  list(Node("signal", "Signal processing", NodeStyleParams = NodeStyleParams(
    fill = "#182B56", fill_middle = "#284A76", fill_end = "#112140",
    fill_opacity = 0.75, fill_end_opacity = 0.92,
    glow_color = "#6BE8FF", glow_radius = 8
  ))),
  ThemeParams = ThemeParams(mode = "holographic")
)
```

Use a targeted `Update()` or the browser properties inspector to edit a node or edge. Use `NodeParams(z_index=...)` and `EdgeParams(z_index=...)` to set layer order. Use `Save()` and `Open()` for editable persistence.

## Reference capability matrix

| Reference element | Implemented behavior | Export and remaining limits |
| --- | --- | --- |
| Holographic panels and network | Gradient fills with independent alpha, glows, existing groups, literal labels, and connected network layers | Gradient stops and text remain native in PowerPoint. No refraction or backdrop sampling. The reference has more circuit traces and side annotations. |
| Neon infrastructure | Colored connector glows, manually placed infrastructure layers, database and cloud stencils | Office retains native attachments and glow objects. The reference has more perspective-rendered server stacks and embedded telemetry panels. |
| Technical HUD | Editable concentric rings and 146 sampled polygon sectors, warm/cool accents, and routed annotations | Sectors remain native freeforms in PowerPoint. Curved sector boundaries are sampled and there are no mask-based textures. |
| Isometric architecture | Independently editable polygon faces and declared connectors across layered objects | The faces are projected in two dimensions. There is no perspective transform, lighting simulation, occlusion solver, or automatic face alignment. |
| Text | DiagramEngine literal labels with adjustable family, size, weight, color, and alignment by shape | TextEngine has a standalone rich-text component contract. No shape-relative rich-text span binding was added. Use the host to compose a separate TextEngine component when rich spans are required. |
| Quantitative charts and tables | PlotEngine can supply an independently authored chart and TableEngine an independently authored table at the report level | These diagrams use literal labels and illustrative relationships. They contain no embedded quantitative charts, table adapters, or telemetry claims. |
| Export behavior | Native Save/Open and source generation keep style values and identities. Browser SVG and Print / PDF preserve the composition. PowerPoint uses DrawingML gradient fills, glow effects and native connectors. | Browser and Office use different paint algorithms. Foreign interchange formats can retain the native companion while simplifying visible effects. |

The supplied reference pictures remain visual targets. The editable studies use the reference compositions and color relationships with simpler detail and geometry.
