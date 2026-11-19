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

## Build editable paths and lighting

Set `NodeParams(shape="path", path=...)` to draw an absolute, unit-box vector path. Commands must be uppercase `M`, `L`, `C`, or `Z` with whitespace-separated coordinates in [0, 1]. `M` starts a new contour. Give a closed inner contour the opposite winding to make a hole. Open paths can serve as technical traces with `fill_opacity=0`. Curves are editable through the Path field in the browser inspector. Path bounds are the declared node box, and pointer selection uses the painted surface. Connections use box-side sites.

Use `clip_path` to cut the visible shape surface to a second path. Text and ports stay independently editable. Chrome, SVG, and PDF preserve the clip. PowerPoint keeps the unclipped freeform and the exact clip path in the native companion.

Use `NodeStyleParams(fill_kind="radial", fill_stops=...)` for a centered gradient. Each stop is a position, hex color, and opacity. Supply 2–12 strictly increasing stops with endpoints at 0 and 1. Explicit stops override the legacy two- and three-color gradient fields. Browser, SVG, and PDF use the same stop positions. PowerPoint uses its native path-gradient interpolation and retains the original values in the companion.

MCP accepts the same native stop rows as JSON arrays. For example, pass `"fill_stops": [[0, "#08192F", 1], [0.4, "#327DF0", 0.7], [1, "#9EF5EA", 0.3]]` to `diagram_node`, `diagram_update`, or a `diagram_restyle` role style. Use `[]` to return to the ordinary fill fields. Polygon vertices and connector waypoints are arrays of coordinate pairs. Normalized vector paths remain strings in the existing path grammar.

```python
from diagramengine import Diagram, Node, NodeParams, NodeStyleParams

diagram = Diagram([Node(
    "lens", "Optical panel",
    NodeParams=NodeParams(shape="path", path="M 0 .1 L .9 0 C 1 0 1 .1 1 .2 L 1 1 L 0 1 Z"),
    NodeStyleParams=NodeStyleParams(fill_kind="radial", fill_stops=[
        (0, "#9FE5FF", 1), (.32, "#407DB3", .95), (1, "#122441", .9),
    ]),
)])
```

```r
library(DiagramEngine)

diagram <- Diagram(list(Node(
  "lens", "Optical panel",
  NodeParams = NodeParams(shape = "path", path = "M 0 .1 L .9 0 C 1 0 1 .1 1 .2 L 1 1 L 0 1 Z"),
  NodeStyleParams = NodeStyleParams(fill_kind = "radial", fill_stops = list(
    list(0, "#9FE5FF", 1), list(0.32, "#407DB3", 0.95), list(1, "#122441", 0.9)
  ))
)))
```

## Add reusable technical surfaces

`NodeStyleParams(pattern_path=..., pattern_size=..., pattern_color=..., pattern_opacity=...)` repeats a normalized M/L/C/Z stroke motif inside the node shape. Pattern tiles use diagram pixels. `mask_path` defines a white vector aperture over the painted surface. Existing `clip_path` also applies. Labels and ports remain independent. Pattern and mask render in HTML, SVG, and PDF. Editable PowerPoint keeps the native geometry and records the exact pattern and mask in the companion.

`stroke_end` supplies the second stroke color. Node gradients run across the local box diagonal. Edge gradients run from source to target. Arrowheads retain the base color. Native PowerPoint uses its own editable line-gradient orientation.

`glow_color` and `glow_radius` specify the near glow. `halo_color` and `halo_radius` add a broad pass. Node directional shadow uses `shadow_x`, `shadow_y`, `shadow_radius`, and `shadow_color`. Browser and SVG apply these through a shared filter stack. PowerPoint renders one native glow with the directional shadow and stores the full stack in the companion.

Use `IsometricBlock(..., detail="equipment")` for projected bezels, vent banks, status marks, and lid details. These are independently editable compound paths with stable IDs. The R spelling is the same. The existing `slots` setting adds separate slot shapes when desired.

The original reference board and lossless crops are [preserved here](visual-references/README.md). [Reproduce the comparison](../tools/compare_reference_studies.py) from prior and current Chrome captures.

## Projected scenes

[Build projected assemblies, face attachments, and equipment](PROJECTED-SCENES.md) using the public R and Python APIs.

## Structural study authoring

The rebuilt studies use diagonal circuit harnesses around a model core, grouped infrastructure banks, a face-filling radial instrument, and vertically layered cloud platforms. Technical linework is native vector geometry. Existing connector identities and endpoints remain in the documents.

Use `IsometricBlock(..., tiers=4, bevel=2, grouped=True)` in Python or `grouped=TRUE` in R to build an assembly that moves as one native group while keeping its cap, sides, seams, and projected details editable. The top face retains the supplied ID and remains a valid connector endpoint. The parent uses the suffix `.assembly`.

Use `NodeStyleParams(label_angle=-18)` for a diagonal plain label in the browser, SVG, and PowerPoint. Geometry and ports stay fixed. Groups, technical compartments, and images keep their established label layout.

## Build editable instruments, racks, and cable bundles

The builders in this section use the bundled DiagramEngine kernel and require Node.js 18 or later. They return ordinary `nodes` and `edges` lists for `Diagram()`. Generated elements can be edited, regrouped or deleted independently. Use different prefixes for distinct components.

- `RadialInstrument(id, x, y, diameter, segments, rings, gap, ...)` produces concentric editable sectors. Each ID is `prefix.ring.sector`. You can also create a single shape using `NodeParams(shape="sector", sector_start=30, sector_sweep=120, sector_inner=.7)`. Zero degrees is the right edge and angles advance clockwise. Use a square box for a circular sector and an inner radius of zero for a filled wedge. Sectors use cubic paths, including an independent inner contour for full rings. Sector connectors use box-side attachment sites.
- `IsometricBlock(id, x, y, width, depth, height, slots=...)` generates a top and two independently shaded faces, plus optional rack marks. The top uses the supplied ID. The helper computes one aligned two-dimensional projection. Subsequent independent face edits are ordinary geometry edits. Move the faces together when the assembled rack should remain aligned.
- `SignalBundle(id, source, target, waypoints, colors, spacing, ...)` emits one editable curved edge per color, with offset authored waypoints and a shared pair of endpoint IDs. The route is a caller-authored guide. PowerPoint retains native attached connectors and stores exact curved waypoints in the companion. The browser and SVG show the complete route.

The four bilingual reference programs use these same APIs. See the [Python example](../examples/reference-composition.py) and [R example](../examples/reference-composition.R).

## Reference capability matrix

| Reference element | Implemented behavior | Export and remaining limits |
| --- | --- | --- |
| Holographic panels and network | Gradient fills with independent alpha, glows, existing groups, literal labels, and connected network layers | Gradient stops and text remain native in PowerPoint. No refraction or backdrop sampling. The reference has more circuit traces and side annotations. |
| Neon infrastructure | Colored connector glows, reusable isometric racks, bundled curved routes, database and cloud stencils | Office retains native attachments and glow objects. The reference has more perspective-rendered server stacks and embedded telemetry panels. |
| Technical HUD | Editable concentric rings and 146 curved sectors, two additional curved scales, warm/cool accents, and routed annotations | Sectors remain native cubic freeforms in PowerPoint. They use quarter-turn cubic approximations. Masks and fine surface textures remain outside this study. |
| Isometric architecture | Reusable isometric rack geometry, independently editable faces and bundled connectors across layered objects | The faces are projected in two dimensions. There is no perspective transform, lighting simulation, occlusion solver, or automatic face alignment. |
| Text | DiagramEngine literal labels with adjustable family, size, weight, color, and alignment by shape | TextEngine has a standalone rich-text component contract. No shape-relative rich-text span binding was added. Use the host to compose a separate TextEngine component when rich spans are required. |
| Quantitative charts and tables | PlotEngine can supply an independently authored chart and TableEngine an independently authored table at the report level | These diagrams use literal labels and illustrative relationships. They contain no embedded quantitative charts, table adapters, or telemetry claims. |
| Export behavior | Native Save/Open and source generation keep style values and identities. Browser SVG and Print / PDF preserve the composition. PowerPoint uses DrawingML gradient fills, glow effects and native connectors. | Browser and Office use different paint algorithms. Foreign interchange formats can retain the native companion while simplifying visible effects. |

The supplied reference pictures remain visual targets. The editable studies use the reference compositions and color relationships with simpler detail and geometry.
