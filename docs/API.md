# Public API

Discover returns actual installed signatures. Python imports diagramengine; R uses library(DiagramEngine). Named configuration records replace the specified complete configuration.

## NodeParams

```python
NodeParams(x: float | None = None, y: float | None = None, width: float = 180, height: float = 90, shape: Literal['rectangle', 'roundrect', 'ellipse', 'diamond', 'document', 'database', 'terminator', 'input-output', 'subprocess', 'internal-storage', 'preparation', 'off-page', 'cloud', 'manual-input', 'manual-operation', 'note', 'group', 'image', 'polygon', 'sector', 'path'] = 'roundrect', parent: str | int | None = None, z_index: int = 0, vertices: tuple[tuple[float, float], ...] | list[list[float] | tuple[float, float]] = (), sector_start: float = 0, sector_sweep: float = 90, sector_inner: float = 0.7, path: str = '', clip_path: str = '') -> None
```

| Field | Type | Default | Choices / bounds |
|---|---|---|---|
| `x` | number or null | `None` | -1000000 / 1000000 |
| `y` | number or null | `None` | -1000000 / 1000000 |
| `width` | number | `180` | 40 / 4000 |
| `height` | number | `90` | 30 / 4000 |
| `shape` | string | `roundrect` | rectangle, roundrect, ellipse, diamond, document, database, terminator, input-output, subprocess, internal-storage, preparation, off-page, note, group, image |
| `parent` | id or null | `None` |  |
| `z_index` | integer | `0` | -1000 / 1000 |

## NodeStyleParams

```python
NodeStyleParams(fill: str | None = None, color: str | None = None, border_color: str | None = None, border_width: float = 1.5, border_style: Literal['solid', 'dashed', 'dotted'] = 'solid', font_size: float = 14, font_family: str | None = None, font_weight: int = 600, opacity: float = 1, shadow: bool = True, radius: float = 12, fill_end: str | None = None, fill_middle: str | None = None, fill_middle_position: float = 0.5, fill_angle: float = 90, fill_opacity: float = 1, fill_end_opacity: float = 1, glow_color: str | None = None, glow_radius: float = 0, fill_kind: Literal['linear', 'radial'] = 'linear', fill_stops: tuple[tuple[float, str, float], ...] | list[tuple[float, str, float] | list] = (), pattern_path: str = '', pattern_size: float = 12, pattern_color: str | None = None, pattern_opacity: float = 0.35, mask_path: str = '', halo_color: str | None = None, halo_radius: float = 0, shadow_x: float = 0, shadow_y: float = 0, shadow_radius: float = 0, shadow_color: str | None = None, stroke_end: str | None = None, label_angle: float = 0) -> None
```

| Field | Type | Default | Choices / bounds |
|---|---|---|---|
| `fill` | color or null | `None` |  |
| `color` | color or null | `None` |  |
| `border_color` | color or null | `None` |  |
| `border_width` | number | `1.5` | 0 / 20 |
| `border_style` | string | `solid` | solid, dashed, dotted |
| `font_size` | number | `14` | 6 / 100 |
| `font_family` | font or null | `None` |  |
| `font_weight` | integer | `600` | 100 / 900 |
| `opacity` | number | `1` | 0 / 1 |
| `shadow` | boolean | `True` |  |
| `radius` | number | `12` | 0 / 200 |

## EdgeParams

```python
EdgeParams(direction: Literal['directed', 'undirected', 'bidirectional'] = 'directed', routing: Literal['curve', 'straight', 'orthogonal'] = 'curve', arrowhead: Literal['triangle', 'arrow', 'circle', 'none'] = 'triangle', arrow_size: float = 8, source_port: str | None = None, target_port: str | None = None, z_index: int = 0, label_offset_x: float = 0, label_offset_y: float = 0, waypoints: tuple[tuple[float, float], ...] | list[list[float] | tuple[float, float]] = ()) -> None
```

| Field | Type | Default | Choices / bounds |
|---|---|---|---|
| `direction` | string | `directed` | directed, undirected, bidirectional |
| `routing` | string | `curve` | curve, straight, orthogonal |
| `arrowhead` | string | `triangle` | triangle, arrow, circle, none |
| `arrow_size` | number | `8` | 3 / 30 |
| `source_port` | string or null | `None` |  |
| `target_port` | string or null | `None` |  |
| `z_index` | integer | `0` | -1000 / 1000 |
| `label_offset_x` | number | `0` | -1000000 / 1000000 |
| `label_offset_y` | number | `0` | -1000000 / 1000000 |
| waypoints | ordered coordinate pairs | empty | 64 pairs, each coordinate between -1000000 and 1000000 |

## EdgeStyleParams

```python
EdgeStyleParams(color: str | None = None, width: float = 2, dash: Literal['solid', 'dashed', 'dotted'] = 'solid', font_size: float = 12, font_family: str | None = None, opacity: float = 1, glow_color: str | None = None, glow_radius: float = 0, halo_color: str | None = None, halo_radius: float = 0, stroke_end: str | None = None, label_color: str | None = None) -> None
```

| Field | Type | Default | Choices / bounds |
|---|---|---|---|
| `color` | color or null | `None` |  |
| `width` | number | `2` | 0.5 / 15 |
| `dash` | string | `solid` | solid, dashed, dotted |
| `font_size` | number | `12` | 6 / 60 |
| `font_family` | font or null | `None` |  |
| `opacity` | number | `1` | 0 / 1 |
| `label_color` | color or null | `None` | Caption text only |

## ImageParams

```python
ImageParams(src: str = '', alt: str = '', fit: Literal['contain', 'cover'] = 'contain') -> None
```

| Field | Type | Default | Choices / bounds |
|---|---|---|---|
| `src` | image | `` |  |
| `alt` | string | `` |  |
| `fit` | string | `contain` | contain, cover |

## Port

```python
Port(id: str, side: Literal['left', 'right', 'top', 'bottom'] = 'right', offset: float = 0.5, label: str = '', direction: Literal['input', 'output', 'both'] = 'both', value_type: str = '', max_connections: int | None = None) -> None
```

Named ports constrain attachment roles. Literal nonempty `value_type` values must match across a connection. `max_connections=None` (R `NULL`) is unlimited; zero blocks the named port; one self-loop using the same port counts as one incident edge. Default node connections remain a separate, explicitly untyped choice. Browser connection controls reject mismatches and exhausted ports before creating an edge. Prepared Polars/data.table `ports` list columns accept the same named record fields.

| Field | Type | Default | Choices / bounds |
|---|---|---|---|
| `id` | port | `None` |  |
| `side` | string | `right` | left, right, top, bottom |
| `offset` | number | `0.5` | 0 / 1 |
| `label` | string | `` |  |
| `direction` | string | `both` | input, output, both |
| `value_type` | string | `` |  |
| `max_connections` | integer or null | `None` | 0 / 10000 |

## ThemeParams

```python
ThemeParams(mode: Literal['paper', 'ink', 'holographic', 'glassmorphism', 'neon', 'hud', 'isometric', 'executive', 'scientific', 'minimal-technical'] = 'paper', accent: str | None = None, background: str | None = None, foreground: str | None = None, muted: str | None = None, grid_color: str | None = None, font_family: str = 'Inter,system-ui,sans-serif', node_background: str | None = None, selection_color: str | None = None) -> None
```

| Field | Type | Default | Choices / bounds |
|---|---|---|---|
| `mode` | string | `paper` | paper, ink |
| `accent` | color or null | `None` |  |
| `background` | color or null | `None` |  |
| `foreground` | color or null | `None` |  |
| `muted` | color or null | `None` |  |
| `grid_color` | color or null | `None` |  |
| `font_family` | font | `Inter,system-ui,sans-serif` |  |
| `node_background` | color or null | `None` |  |
| `selection_color` | color or null | `None` |  |

## LayoutParams

```python
LayoutParams(algorithm: Literal['dagre', 'grid', 'elk-layered', 'elk-radial'] = 'dagre', direction: Literal['LR', 'TB', 'RL', 'BT'] = 'LR', gap: float = 40, rank_gap: float = 80, columns: int = 3, snap: bool = True, grid: float = 20, fit_groups: bool = True, padding: float = 28, header: float = 40) -> None
```

| Field | Type | Default | Choices / bounds |
|---|---|---|---|
| `algorithm` | string | `dagre` | dagre, grid, elk-layered, elk-radial |
| `direction` | string | `LR` | LR, TB, RL, BT |
| `gap` | number | `40` | 0 / 500 |
| `rank_gap` | number | `80` | 0 / 500 |
| `columns` | integer | `3` | 1 / 30 |
| `snap` | boolean | `True` |  |
| `grid` | number | `20` | 1 / 100 |
| `fit_groups` | boolean | `True` |  |
| `padding` | number | `28` | 0 / 200 |
| `header` | number | `40` | 0 / 200 |

## EditorParams

```python
EditorParams(editable: bool = True, toolbar: bool = True, inspector: bool = True, minimap: bool = True, height: int = 680, palette: bool = True, grid_visible: bool = True, guides: bool = True) -> None
```

| Field | Type | Default | Choices / bounds |
|---|---|---|---|
| `editable` | boolean | `True` |  |
| `toolbar` | boolean | `True` |  |
| `inspector` | boolean | `True` |  |
| `minimap` | boolean | `True` |  |
| `height` | integer | `680` | 280 / 2000 |
| `palette` | boolean | `True` |  |
| `grid_visible` | boolean | `True` |  |
| `guides` | boolean | `True` |  |

## InteractionParams

```python
InteractionParams(min_zoom: float = 0.15, max_zoom: float = 3, pan: bool = True, selection: bool = True, connectable: bool = True) -> None
```

| Field | Type | Default | Choices / bounds |
|---|---|---|---|
| `min_zoom` | number | `0.15` | 0.05 / 4 |
| `max_zoom` | number | `3` | 0.1 / 8 |
| `pan` | boolean | `True` |  |
| `selection` | boolean | `True` |  |
| `connectable` | boolean | `True` |  |

## ViewportParams

```python
ViewportParams(x: float = 0, y: float = 0, zoom: float = 1) -> None
```

| Field | Type | Default | Choices / bounds |
|---|---|---|---|
| `x` | number | `0` | -1000000 / 1000000 |
| `y` | number | `0` | -1000000 / 1000000 |
| `zoom` | number | `1` | 0.05 / 8 |

## BpmnParams

Use the named constructor on Node, Edge or targeted Update. Node fields are role, gateway_direction, default_flow, documentation and duration. Edge fields are condition and documentation. Null fields are omitted. Inspect returns the resulting canonical BPMN metadata. See the [BPMN guide](BPMN.md) for examples and supported combinations.

## NodeContentParams

```python
NodeContentParams(kind: Literal['plain', 'uml-class', 'uml-component', 'erd-entity', 'service', 'bpmn-task', 'bpmn-start', 'bpmn-end', 'bpmn-timer-catch', 'bpmn-gateway', 'bpmn-parallel-gateway', 'bpmn-inclusive-gateway'] = 'plain', details: str = '', footer: str = '', stereotype: str = '') -> None
```

| Field | Type | Default | Choices / bounds |
|---|---|---|---|
| `kind` | string | `plain` | plain, uml-class, uml-component, erd-entity, service, bpmn-task, bpmn-start, bpmn-end, bpmn-timer-catch, bpmn-gateway, bpmn-parallel-gateway, bpmn-inclusive-gateway |
| `details` | string | `` |  |
| `footer` | string | `` |  |
| `stereotype` | string | `` |  |

## Node

```python
Node(id, label='', NodeParams=None, NodeStyleParams=None, ImageParams=None, NodeContentParams=None, ports=(), metadata=None, BpmnParams: BpmnParams | None = None)
```

## Edge

```python
Edge(id, source, target, label='', EdgeParams=None, EdgeStyleParams=None, metadata=None, BpmnParams: BpmnParams | None = None)
```

## Diagram

```python
Diagram(nodes=(), edges=(), id=None, title='Untitled diagram', ThemeParams=None, LayoutParams=None, EditorParams=None, InteractionParams=None, ViewportParams=None, metadata=None)
```

## TypographyParams

```python
TypographyParams(body_size: float = 16, scale: float = 1.2, font_family: str | None = None, heading_family: str | None = None, annotation_family: str | None = None, body_weight: int = 600, heading_weight: int = 700) -> None
```

Set a font scale and optional families for headings, body labels and annotations. See [design systems](DESIGN-SYSTEMS.md).

## DesignSpacingParams

```python
DesignSpacingParams(gap: float | None = None, rank_gap: float | None = None, padding: float | None = None, header: float | None = None) -> None
```

Supply optional native gaps and group allowances for explicit arrangement. See [design systems](DESIGN-SYSTEMS.md).

## DesignParams

```python
DesignParams(theme: diagramengine.params.ThemeParams | None = None, node_style: diagramengine.params.NodeStyleParams | None = None, group_style: diagramengine.params.NodeStyleParams | None = None, note_style: diagramengine.params.NodeStyleParams | None = None, technical_style: diagramengine.params.NodeStyleParams | None = None, edge_style: diagramengine.params.EdgeStyleParams | None = None, section_style: diagramengine.params.NodeStyleParams | None = None, reference_style: diagramengine.params.NodeStyleParams | None = None, typography: diagramengine.design.TypographyParams | None = None, spacing: diagramengine.design.DesignSpacingParams | None = None) -> None
```

## PublicationParams

```python
PublicationParams(width: int = 1440, height: int = 900, minimum_label: int = 16, max_pages: int = 160) -> None
```

## ComposePublication

```python
ComposePublication(document, PublicationParams: diagramengine.multiscale.PublicationParams = PublicationParams(width=1440, height=900, minimum_label=16, max_pages=160), *, node: str = 'node', timeout: float = 120)
```

## RefreshPublication

```python
RefreshPublication(previous, incoming, *, reviewed=None, PublicationParams=None, decisions=None, node='node', timeout=120)
```

## ExportPublicationReview

```python
ExportPublicationReview(previous, proposal, path)
```

Find the document format, publishing controls, and source refresh results in [multi-scale publication](MULTISCALE-PUBLICATION.md).

## Restyle

```python
Restyle(document, design: diagramengine.design.DesignParams, *, preserve_nodes=(), preserve_edges=(), preserve_original=True)
```

Combine native themes and role styles with optional typography and spacing. Restyle preserves native geometry, topology, labels, ports and metadata. See [design systems](DESIGN-SYSTEMS.md).

## Update

```python
Update(document, target=None, kind='node', label=None, title=None, source_id=None, target_id=None, NodeParams=None, NodeStyleParams=None, ImageParams=None, NodeContentParams=None, ports=None, EdgeParams=None, EdgeStyleParams=None, metadata=None, nodes=None, edges=None, remove_nodes=(), remove_edges=(), cascade=False, ThemeParams=None, LayoutParams=None, EditorParams=None, InteractionParams=None, ViewportParams=None, BpmnParams: BpmnParams | None = None)
```

## Rename

```python
Rename(document, target, new_id, kind='node')
```

## RenamePort

```python
RenamePort(document, node_id, port_id: 'str', new_id: 'str', *, node: 'str' = 'node', timeout: 'float' = 60)
```

Edit a named port ID on one typed node and update its matching connection endpoints atomically. Port constraints, connector identities and authored geometry are preserved. See [keyboard connection editing](GRAPH-AUTHORING.md#edit-connections-from-the-keyboard).

## Inspect

```python
Inspect(document, target=None, kind='node')
```

Without a target, Inspect returns the diagram id, lists of typed node and edge IDs, and the complete native document under document. Use Open to obtain just that document. After a native JSON round trip, R may store an integral numeric value as an integer instead of a double. Typed numeric IDs remain distinct from string IDs. Inspect with a target and kind returns the matching native record.

The native document uses JSON value types across R, Python, and the browser.

| Field | Round-trip contract |
| --- | --- |
| Diagram, node, edge, and parent identities | String IDs and safe integral numeric IDs are separate namespaces. Numeric IDs must be within ±9,007,199,254,740,991. Integer and double storage of the same number identifies the same item in R. Numeric `-0` and `0` also identify the same item. |
| Coordinates, waypoints, offsets, and numeric metadata | Finite binary64 values retain their precision, including signed zero. Native R storage can vary between integer and double for integral values. Use text for exact decimal quantities or exact integers outside the safe range. |
| Ports | Port names and value-type declarations are strings. Source and target port references remain attached to their owning typed node identities. |
| Optional values | Use `NULL` in R or `None` in Python for a supported JSON null. Constructor defaults fill omitted fields. Use explicit text for a domain-specific missing-value marker. |

Generated R code may represent an integral JSON number using a double because unadorned R numeric literals are doubles. For bit-level comparisons of numeric quantities, compare their binary64 values after conversion to double. For editable PowerPoint, the native companion is the authoritative diagram. Office slide coordinates and drawing units have their own precision and can change during manual edits.

## CompareRevisions

```python
CompareRevisions(before, after, *, node: 'str' = 'node', timeout: 'float' = 60)
```

Report additions, removals, native field changes and record order by typed identity. See [native change review](REVISION-REVIEW.md).

## ReconcileRevisions

```python
ReconcileRevisions(base, reviewed, incoming, *, decisions=None, node='node', timeout=60)
```

Review a three-way proposal against a shared saved base. Compatible changes return a validated detached diagram and incompatible changes return the first conflict. See [native change review](REVISION-REVIEW.md).

## Save

```python
Save(document, path)
```

## Open

```python
Open(source)
```

## Code

```python
Code(document, language='python', mode='concise')
```

For a `DiagramEngineScene3D` record, `Code` emits the Scene3D constructors. `language` is `python` or `r`, and `mode` is `concise` or `complete`. Names and argument order match in both languages. A field the constructors would drop or rewrite raises `Code cannot express scene3d field "<path>"`. Running the result and calling `Save` reproduces the canonical JSON. The same Python process exposes those operations to an agent as `scene3d_create`, `scene3d_edit`, `scene3d_inspect`, `scene3d_render`, `scene3d_export`, and `scene3d_import`. Render writes HTML through `Export`. `scene3d_import` reads a workspace glTF, GLB, or tessellated STEP file into mesh geometry.

```python
from pathlib import Path
import subprocess
import sys
import tempfile
from diagramengine import (
    Code, Save, Scene3D, Scene3DAssembly, Scene3DCamera, Scene3DCylinder,
    Scene3DMaterialParams, Scene3DMetaParams, Scene3DPart,
)

scene = Scene3D(
    meta=Scene3DMetaParams(id="demo", title="Demo", units="mm"),
    materials={"steel": Scene3DMaterialParams(color="#9da3ab", metal=0.9, gloss=80)},
    assemblies=[Scene3DAssembly("root", "Demo")],
    parts=[Scene3DPart("shaft", "Shaft", "root", "steel", [Scene3DCylinder(10, -50, 50)])],
    cameras={"home": Scene3DCamera(35, 20)},
)
folder = Path(tempfile.mkdtemp())
original = folder / "original.scene3d.json"
Save(scene, original)
source = Code(scene, "python", "concise")
dest = folder / "rebuilt.scene3d.json"
script = folder / "rebuild.py"
script.write_text(source + "Save(scene, r'" + dest.as_posix() + "')\n", encoding="utf-8")
subprocess.run([sys.executable, str(script)], check=True)
assert dest.read_bytes() == original.read_bytes()
```

## Render

```python
Render(document, assets=True, mode='author')
```

## Assets

```python
Assets()
```

## RenderPreview

`RenderPreview(document, output, *, width=1440, height=900, minimum_label_size=12, channel=None, pdf=False, timeout=30)` opens the installed SVG renderer in a background Chromium context and writes fitted PNG, intrinsic SVG, optional vector PDF, and a typed visual receipt. It accepts a new directory and one native document page. Use the CLI or MCP with native R documents. [Preview settings and measurements](AGENT-VISUAL-REVIEW.md)

## ComparePreviews

Python `ComparePreviews(candidates, output, *, width=1440, height=900, minimum_label_size=12, channel=None, timeout=30, reference=None)` uses one headless browser to fit named native layouts at a common frame. It preserves every render, reports text and route evidence, and provides a labelled contact sheet with an optional original raster. [Agent comparison workflow](AGENT-VISUAL-REVIEW.md#compare-candidate-designs)

## ExploreLayouts

Python `ExploreLayouts(document, output, *, width=1440, height=900, minimum_label_size=12, reflow=False, polish=False, channel=None, node="node", timeout=30)` renders and saves existing and proposed native layouts. MCP and the workspace CLI take native pages authored in R or Python. [Explore layouts](AGENT-VISUAL-REVIEW.md#explore-layouts-and-keep-editable-candidates)

## InspectPreview

Python `InspectPreview(review, *, candidate=None, reference=False, region=None)` reads a saved browser preview or its exact pixel region, with the full review receipt and original PNG digest. [Full-resolution review](AGENT-VISUAL-REVIEW.md#inspect-a-candidate-at-full-resolution)

## ExportReviewedDiagram

Python `ExportReviewedDiagram(document, review, output, *, expected_png_sha256, candidate=None, formats=("html", "pptx", "r", "python"))` binds the native value and editable deliverables to the reviewed artwork. Both operations accept native R documents through the CLI and MCP. [Reviewed delivery](AGENT-VISUAL-REVIEW.md#inspect-a-candidate-at-full-resolution)

## Export

```python
Export(document, path, format=None, mode='author', node='node', timeout=60)
```

Host formats: JSON, HTML, editable PowerPoint (`pptx`), readable R/Python, Mermaid, Graphviz DOT and uncompressed draw.io XML. Browser-only SVG/PNG. **Print / PDF** opens a diagram-only preview from either HTML mode. Choose A4 or Letter and an orientation, then print or save as PDF through the browser. Arrange and interchange require Node.js 18+ on the host. R PowerPoint needs optional `zip`; see [PowerPoint fidelity](POWERPOINT.md). A DiagramEngineScene3D record exports offline HTML for the WebGL view, and SVG, PDF, and editable PowerPoint for the 2D sheets at kinematic rest. Studio File > Export still exports the open native project.

## Group and Ungroup

Python and R expose `Group(document, ids, id, label="Group")` and `Ungroup(document, ids)`. Both use the same native operations as the Studio editor. Use `diagram_group` and `diagram_ungroup` over MCP. Select exact typed identities. Grouping preserves placement through world-coordinate transforms and retains native connector geometry. Coordinate transforms use binary64 arithmetic. Ungrouping refuses when a selected group has a direct connection. [Grouping and layer rules](GRAPH-AUTHORING.md#group-native-nodes)

## Align

`Align(document, ids, mode, node="node", timeout=60)` aligns explicit nodes in R and Python using the same operation as **Align & layers** in the editor. Use a list to preserve mixed numeric and string identities. Available modes are left, right, top, bottom, center-x, center-y, distribute-x and distribute-y. Distribution requires at least three objects and room for equal gaps.

Alignment checks each moved child's existing group and its header space. A move that would take a previously contained child outside its group refuses as a whole. Rigidly moved groups carry their internal waypoints while external waypoint coordinates remain authored. Select a group or its descendants separately. The mounted method is `Align(ids, mode)`, and MCP exposes `diagram_align`.

## ArrangeForFrame

```python
ArrangeForFrame(document, width=1080, height=608, *, reflow=False,
                minimum_font_size=0, node="node", timeout=60)
```

R uses the same named arguments. The operation returns a detached native
diagram arranged for the viewing frame. Default packing protects the internal
layout of authored sections and moves connected protected sections together.
Set `reflow` explicitly to let the solver resize shapes for their labels,
move group contents, and rebuild eligible routes. `minimum_font_size` sets
a native font floor from 6 to 100 pixels during reflow. Zero retains authored
text sizes. With a font floor, eligible flat graphs can size plain rectangular
cards to their label. For a graph with separate labelled components, explicit
reflow can fit each component with its captioned routes intact and pack the
results into the frame. The solver compares fitted text, connector crossings,
and shared channels with the ordinary reflow before choosing a compact
candidate. Frame width and height range
from 160 to 4,000 pixels and guide layout selection. Export dimensions are
controlled by the export API.

`FitLabels(document, ids=None, *, node="node", timeout=60)` sizes native shapes
without moving them. R uses `ids=NULL` for all labels. Use a list for mixed
typed identities. Desktop and detached sizing share the native geometry
operation. Detached sizing estimates fonts, so check the fitted result with
[a rendered preview](AGENT-VISUAL-REVIEW.md).

The operation supports 2 to 75 shapes and up to 150 orthogonal connections
between distinct nodes. Independent panels can be packed without connections.
External BPMN labels remain outside the measured scope. The installed host
uses Node.js and estimated text metrics. Studio's preview uses browser font
metrics. Preview the result in the intended format before publishing.
[Native layout and persistence](CONTRACT.md#retained-editing)

## FitContainers

Python `FitContainers(document, ids=None, *, node="node", timeout=60)` and
R `FitContainers(document, ids=NULL, node="node", timeout=60)` fit native group
bounds using Studio's existing geometry operation. Use a list for mixed
numeric and string identities. A null selection fits all groups deepest
first. An explicit selection can contain a group or one of its child groups.
MCP exposes `diagram_fit_containers`.

The resulting document keeps leaf world positions, authored relationships and
waypoints. Group bounds and compensating child coordinates may change. Group
fit uses the configured header and padding around the direct children. Review
derived routes and captions after fitting, especially routes that extend beyond
the new bounds. [Native layout](GRAPH-AUTHORING.md).

## ReviewRoutes

```python
ReviewRoutes(document, *, node: str = 'node', timeout: float = 60)
```

Use the shared native route review or propose caption-offset corrections from a detached document. See [the agent workflow and review bounds](GRAPH-AUTHORING.md#review-and-refine-from-r-or-python).

## SeparateCaptions

```python
SeparateCaptions(document, ids: list[str | int] | tuple[str | int, ...] | None = None, *, attach_to_route: bool = False, node: str = 'node', timeout: float = 60)
```

Use the shared native route review or propose caption-offset corrections from a detached document. See [the agent workflow and review bounds](GRAPH-AUTHORING.md#review-and-refine-from-r-or-python).

## SeparateChannels

```python
SeparateChannels(document, ids: list[str | int] | tuple[str | int, ...], *, node: str = 'node', timeout: float = 60)
```

Propose spaced automatic attachments after bounded native route review. See [the agent workflow and review bounds](GRAPH-AUTHORING.md#review-and-refine-from-r-or-python).

## Arrange

```python
Arrange(document, ids=None, fixed=(), LayoutParams=None, node='node', timeout=60)
```

## InsertStep

`InsertStep(document, connection, step, next_id, input_port=None, output_port=None, node="node", timeout=60, *, make_room=False)` returns a detached diagram. Use `NULL` for omitted optional ports in R. The operation requires Node.js 18+ in R and Python and is available through MCP as `diagram_insert_step`.

Supply a new `Node()` and an unused downstream connection identity. The original directed connection retains its identity, caption, authored caption offsets, source attachment and metadata on the upstream segment. The downstream segment inherits its line and routing settings and attaches to the original target and port. It starts with an empty caption and metadata.

Supply both coordinates for manual placement. If you omit both, DiagramEngine tries five clear positions between or alongside sibling endpoints and uses their common container. Across containers it works in the nearest shared parent, or the diagram root, with group bounds and existing shape bounds treated as obstacles. It refuses if no candidate fits. Supply explicit coordinates for a different parent or manual placement. Existing nodes never move during insertion. During automatic placement the existing caption separation can move a default caption clear of shapes. Authored nonzero offsets remain unchanged. Named ports on the inserted node must match any declared types on the corresponding original endpoints. Both resulting connections pass native port, capacity and semantic validation.

With `make_room=True` in Python or `make_room=TRUE` in R, insertion stays on the aligned row or column and shifts only the downstream run that needs space. The step requires automatic coordinates and the endpoints must share a container. The source stays fixed. The edit refuses to move branches, shared nodes, off-axis nodes, or shapes through obstacles or beyond container bounds. The unchanged default uses placement without moving existing shapes.

In a mounted editor, `InsertStep(connection, step, nextId, inputPort, outputPort, expectedRevision, makeRoom)` applies one undoable transaction. It requires an editable authoring session with connection editing enabled. The selection toolbar and keyboard context menu offer a shortcut that prepares a simple node and copies declared port types where needed.

## ReplaceShape

`ReplaceShape(document, node_id, shape, node="node", timeout=60)` changes a plain node among rectangle, roundrect, ellipse, diamond, document and database. Its bounds, identity, content, styles, ports and connection records are retained. The browser recomputes the affected routes from the retained attachments. For semantic shapes, containers and images, use the relevant explicit inspector or model edit.

The editor exposes **Change shape** for a single basic node. `component.ReplaceShape(nodeId, shape, expectedRevision)` makes one undoable edit. The MCP operation is `diagram_replace_shape`. The host operation requires Node.js 18+.

## MoveStep

`MoveStep(document, node_id, connection, make_room=False, node="node", timeout=60, *, compact_origin=False)` reconnects a linear step's original neighbors and moves the same node into a distinct, explicitly chosen directed connection. Set `make_room=True` to allow existing aligned room-making at the destination. Set `compact_origin=True` to close the gap in the original aligned lane in the same transaction. In R use TRUE for either option. The move retains node, edge, port and metadata identities where applicable, and keeps all unaffected geometry. The original two connections must have no authored captions, caption offsets, or metadata. A destination caption stays on the upstream segment of the chosen connection. Authored metadata on the destination refuses. Declared destination port types must match the moving step. The existing removal safeguards also apply to the original lane.

The browser exposes **Move to another connection**, then a **Lane spacing** choice to keep spacing, compact the original lane, make room at the destination, or do both. The mounted method is `MoveStep(nodeId, connection, expectedRevision, makeRoom, compactOrigin)`. The MCP operation is `diagram_move_step`.

## MoveSection

`MoveSection(document, ids, parent=None, x=None, y=None, node="node", timeout=60)` moves distinct sibling nodes as a unit. Supply both destination-local coordinates to set the section?s top-left position or omit both for bounded placement. Use `parent=None` in Python or `NULL` in R to choose the root. The destination may not be a descendant of the selection and must have enough room for its bounding box. Relative positions and descendants are retained. Manual waypoints on connectors whose endpoints both move with the section translate by the same world-coordinate offset. External connector records, including authored waypoints, stay in place.

The browser exposes **Move section to group** and **Move section here**. Mounted authors can call `MoveSection(ids, parent, x, y, expectedRevision)`; MCP exposes `diagram_move_section`.

## ReorderStep

`ReorderStep(document, node_id, direction, node="node", timeout=60)` swaps a step with its adjacent predecessor or successor. The direction is `earlier` or `later`. The four nodes on the affected segment must be aligned in one container, the two interior nodes must share dimensions, and the segment must be unambiguous and directed. Authored labels, caption offsets, and metadata on the three affected connectors cause a refusal. If any of the six ports declares a type, all six must declare the same type.

The two nodes retain their IDs, metadata, and ports and exchange coordinates. The three edge IDs and styles stay in their original sequence slots. All other records stay in place. The mounted editor exposes `ReorderStep(nodeId, direction, expectedRevision)` and records one undo entry. MCP exposes `diagram_reorder_step`.

## Template

`Template(name, title=None, ThemeParams=None, id=None, node="node", timeout=60)` creates an editable native diagram from `approval`, `pipeline`, `experiment`, `incident`, `onboarding`, `organization`, `eligibility`, `service`, `cloud`, `release`, `dependencies`, `handoff`, `purchase-approval`, `parallel-review`, `causal-hypothesis`, `order-erd`, `release-uml`, or `strategy-map`. Supply a typed `id` to distinguish multiple instances of one starter. Each diagram uses the existing node, edge and theme schema. The editor's **Start from template** control previews starters without editing the empty canvas. **Use template** inserts the selected starter and preserves the mounted diagram ID. MCP exposes `diagram_template`. Browse the [template gallery](TEMPLATES-11.md) to choose a starter, then inspect its node IDs and parent fields before editing. The Cloud deployment starter contains zonea and zoneb inside network. For selected ELK layout, pass fixed siblings through the Arrange fixed argument.

The document and database shapes use shared SVG geometry in the browser and SVG export. PowerPoint uses its editable document and cylinder presets. The draw.io mapping uses document and cylinder3. Native companion imports preserve the complete diagram, while literal imports preserve the supported external representation.

## CopySection

`CopySection(document, ids, node="node", timeout=60, title=None)` returns a native diagram containing the selected nodes, descendants and internal edges. Use a list for mixed numeric and string identities in R. Edges to unselected nodes stay with the source. The section uses native Save/Open.

## PasteSection

`PasteSection(document, section, x=None, y=None, node="node", timeout=60)` places the section with fresh node and edge IDs and remaps parent and endpoint references. The same translation applies to manual waypoints, which use diagram-world coordinates. Supply both coordinates to set the top-left corner of the pasted roots. With neither coordinate, the existing paste offset applies. The destination's existing nodes, edges, and configuration stay in place. The host operations require Node.js 18+.

Give a section a reusable name with title, then use Save and Open on its native .diagram.json file. In the editor, select the nodes and open **Components**. Enter a name and choose **Save selection as component**. Choose **Insert component** to add that file to the current view, or right-click a blank point and choose **Insert component here** to control placement. Each insert has fresh identities and one Undo step. The destination keeps its own settings. The component file includes the selected records and the source diagram-level settings and metadata. Use **Browse component folder** to search a local folder of saved .diagram.json files. Subfolders become categories. The selected file opens through the same native validator and shows an SVG preview for up to 300 total nodes and connections. Larger valid components can still be inserted. The folder list stays in the mounted editor session. In a browser without folder selection, use single-file insert.

These operations use the same model as the editor's **Copy** and **Paste** controls. The mounted methods are `Copy(ids)` and `Paste(section, point)`, and the MCP operations are `diagram_copy_section` and `diagram_paste_section`.

## RemoveStep

`RemoveStep(document, node_id, node="node", timeout=60)` returns a detached diagram and requires Node.js 18+. Use `diagram_remove_step` over MCP or `component.RemoveStep(nodeId, expectedRevision)` in an editable browser authoring session. The selection toolbar and keyboard context menu call the same operation and commit one undoable revision.

Choose a plain node or BPMN task with exactly one incoming and one outgoing directed connection and distinct neighbors in the same container. If any endpoint declares a value type, all four ports must declare the same type. A direct connection already in the same direction, a branch, a cross-container relationship, or conflicting nonempty captions or metadata cause a refusal. Ordinary Delete remains available for explicitly removing a node and its incident connections.

The replacement retains the upstream edge's identity, line style and routing, and both outer endpoint attachments. It preserves a sole caption, prefers the upstream caption position when the captions match, and combines metadata whose keys are disjoint or whose values are identical. No other node moves. Undo restores the removed node and both original connections.

## Import

```python
Import(path, format=None, preserve=True, node='node', timeout=60, page=None)
```

## ImportPythonSource

Python `ImportPythonSource(source_root, files=None, *, id="python-source-imports", title="Python module imports")` creates a native diagram from selected local Python import declarations without loading the source modules. The result includes exact file digests, declaration positions and unresolved import evidence. See [source selection and dependency analysis](DEPENDENCIES.md#from-a-python-source-tree-to-an-editable-dependency-diagram).

## ImportJavaScriptSource

Python `ImportJavaScriptSource(source_root, files=None, *, resolution="explicit", id="javascript-source-imports", title="JavaScript and TypeScript declarations")` reads static ESM imports and re-exports. Use the optional TypeScript source matching mode for extensionless imports, and use the recorded byte ranges and unresolved declarations to review the proposed graph. [JavaScript and TypeScript source workflow](JAVASCRIPT-SOURCE.md)

## SourceIndex, DecomposeSource, SourceWorkspace and ComposeSourcePublication

R and Python expose a typed source index and decomposition plan from one native source diagram. Set the strategy and depth with `SourceDecompositionParams`. Extract a component for local review, or assemble the complete hierarchy into a linked native book. The same operations are discoverable through CLI and MCP. [Source hierarchy workflow](SOURCE-HIERARCHY.md)

## SourceDeliveryParams and SelectSourcePublication

Use `SourceDeliveryParams(max_candidates=4, refinement_passes=1, max_review_pages=200, objective="balanced")` with `SelectSourcePublication` to compare native publications using rendered evidence. Use `briefing` for opening-page readability, `trace` for shorter paths to original connectors, or `flow` for forward reading order in declared dependencies. All objectives require exact source records, reachable pages and rendered quality checks. The operation accepts a source diagram, optional `PublicationParams`, the search settings and an optional previous native publication. Refresh retains the accepted architecture while the source and frame support it. The named browser controls are `channel`, `evidence`, `node` and `timeout`. It returns the selected native `publication` and its separate `review`. [Quality-reviewed publication in R, Python, CLI, MCP and Studio](SOURCE-HIERARCHY.md#select-a-quality-reviewed-publication)

## MotionTimeline, WithMotion, EvaluateMotion and ExportMotion

Attach `MotionTimeline` to an existing page with `WithMotion`. Build tracks with `MotionTrack`, `MotionKeyframe`, and `MotionExpression`. Construct planar mechanisms with `FixedJoint`, `RevoluteJoint`, `PrismaticJoint`, `SliderCrank`, `FourBar`, and `CamLift`. Use `MotionClock` to bind transport to a live speed parameter while preserving the current pose. `EvaluateMotion` returns typed object changes at a specified reference time. Export the motion as native JSON or standalone HTML, or use `ExportMotion` to write SVG, PNG, PDF, or MP4. `MotionPlaybackSegment` schedules rate and parameter changes in an MP4. Studio's authoring and playback controls use the same records. [Native motion API and examples](MOTION.md)

## PublishSource

Python `PublishSource(source, output, PublicationParams=None, SourceDeliveryParams=None, *, source_kind="auto", selection=None, previous=None, reviewed=None, decisions=None, powerpoint=False, vector=False, code=False, evidence=False, channel=None, node="node", timeout=120)` delivers a local technical source as a native book, linked reader, and rendered review. It also saves the exact source diagram for Studio and returns a compact receipt. Request linked PDF and SVG with vector=True. Conflicted refreshes return review files and the current supported choices without publishing a candidate. The same workflow is available as CLI `publish-source` and MCP `diagram_publish_source`. R can edit and reconstruct the saved artifacts, and use `SelectSourcePublication` to review a prepared native source. [File-first publishing and refresh](SOURCE-HIERARCHY.md#publish-directly-from-a-local-source)

## ImportOpenAPI

Python `ImportOpenAPI(path, operations, *, id="openapi-contract", title=None, include_inline=False, include_parameters=False)` reads contract references for the specified operation IDs in a local OpenAPI JSON file. Set `include_inline=True` to show inline payload contracts as editable nodes and `include_parameters=True` to trace declared request parameters, inheritance and reusable definitions. [Contract intake and examples](DEPENDENCIES.md#from-an-openapi-contract-to-an-editable-diagram)

## ImportSQLiteSchema

Python `ImportSQLiteSchema(path, tables=None, *, id="sqlite-schema", title=None)` reads a prepared SQLite database's declared tables, columns, and foreign keys into a native editable diagram. Use `tables` to select a schema view. [Schema intake and examples](SQLITE-SCHEMA.md)

## ImportRPackageSource

Python `ImportRPackageSource(source_root, files=None, *, fields=None, include_uninspected=True, id="r-package-declarations", title="R package dependencies")` maps selected R `DESCRIPTION` dependency fields into editable native relationships. [R package intake and examples](R-PACKAGE-SOURCE.md)

## ImportPDFNavigation

Python `ImportPDFNavigation(path, *, mode="outline", pages=None, id="pdf-navigation", title=None)` maps a local PDF's declared bookmark hierarchy or exact internal link targets to editable native diagrams. The CLI and MCP accept the same physical-page scopes. R can consume and publish the native document. [PDF source contract and examples](PDF-NAVIGATION.md)

## ImportCompose

Python `ImportCompose(path, services=None, *, id="compose-services", title=None)` imports declared relationships from a local Compose JSON or YAML file. YAML uses the optional Compose extra. The workspace CLI and MCP output native diagrams that open in R, Python and Studio. [Compose source semantics](COMPOSE-SOURCE.md)

## ImportKubernetes

`ImportKubernetes(path, namespaces=None, *, id="kubernetes-manifests", title=None)` recovers declared workload, Service and Ingress relationships from prepared JSON or YAML. R offers the same arguments with `NULL` defaults and uses the installed Python adapter for source intake. Use the `kubernetes` extra for YAML. [Kubernetes source semantics and refresh](KUBERNETES-SOURCE.md)

## ImportGitHubWorkflow

`ImportGitHubWorkflow(path, jobs=None, *, id=None, title=None)` maps declared job prerequisites and opaque reusable workflow calls from one prepared GitHub Actions YAML file. Selecting jobs includes their transitive prerequisites. R offers the same arguments with `NULL` defaults and uses the installed Python importer. Install the `workflows` Python extra. [GitHub Actions source semantics and refresh](GITHUB-ACTIONS-SOURCE.md)

## ImportNpmLock

Python `ImportNpmLock(path, package_paths=None, *, id="npm-lock-dependencies", title=None, include_optional=True, include_dev=False)` creates an editable diagram from a local npm v2/v3 lockfile. MCP and the workspace CLI preserve exact locations, declared relationship evidence and review observations. [npm lockfile workflow](NPM-LOCK-SOURCE.md)

## ReconstructRaster

Python `ReconstructRaster(path, mode="faithful", *, node="node", normalize_lighting=False)` returns the editable native document and bounded source observations from a local raster. Use `mode="redesign"` to arrange confirmed relationships, or `normalize_lighting=True` to read dark ink under uneven paper illumination. [Review and source evidence](AGENT-VISUAL-REVIEW.md#begin-from-source-evidence)

## AnalyzeDependencies

```python
AnalyzeDependencies(document, edges, targets=None, *, prerequisite_end='source', node='node', timeout=60, structure=False)
```

Analyze explicitly selected relationships as dependencies and get required nodes, typed reachability witnesses, cycle witnesses and a prerequisite-first plan. See [dependency analysis](DEPENDENCIES.md).

## DependencyView

`DependencyView(document, edges, targets, *, id, title=None, direction="prerequisites", prerequisite_end="source", node="node", timeout=60)` projects the selected dependency closure to a separate editable native diagram with a scope receipt. R uses the same named arguments. [Editable source views](DEPENDENCIES.md#derive-an-editable-view-around-a-module)

## Scene3D

```python
Scene3D(meta, materials, assemblies, parts, cameras, kinematics=None, views2d=None, counterpart_map=None, floor=None)
```

Scene3D builds a plain DiagramEngineScene3D record. ValidateScene3D returns validator errors and does not raise. See [scene3d](SCENE3D.md).

## Scene3DMetaParams

```python
Scene3DMetaParams(id: 'str', title: 'str', units: 'Units' = 'mm', subtitle: 'str | None' = None, theme: 'Theme | None' = None, description: 'str | None' = None, xray: 'bool | None' = None) -> None
```

## Scene3DMaterialParams

```python
Scene3DMaterialParams(color: 'str', metal: 'float | None' = None, gloss: 'float | None' = None, spec: 'float | None' = None) -> None
```

## Scene3DAssembly

```python
Scene3DAssembly(id: 'str', label: 'str', parent: 'str | None' = None, expanded: 'bool | None' = None) -> None
```

## Scene3DFloor

```python
Scene3DFloor(y: 'float | None' = None, grid: 'float | None' = None, show: 'bool | None' = None) -> None
```

## Scene3DPart

```python
Scene3DPart(id: 'str', label: 'str', parent: 'str', material: 'str', geometry: 'Sequence[object]', kind: 'str | None' = None, description: 'str | None' = None, specs: 'Sequence[Scene3DSpec] | None' = None, explode: 'Sequence[float] | None' = None, explode_label: 'str | None' = None, drill_down: 'Sequence[object] | None' = None, ghost: 'bool | None' = None) -> None
```

## Scene3DSpec

```python
Scene3DSpec(name: 'str', value: 'str | int | float', unit: 'str | None' = None, source: 'str | None' = None) -> None
```

## Scene3DTransformParams

```python
Scene3DTransformParams(translate: 'Sequence[float] | None' = None, rotate_deg: 'Sequence[float] | None' = None, scale: 'Sequence[float] | None' = None) -> None
```

## Scene3DBox

```python
Scene3DBox(min: 'Sequence[float]', max: 'Sequence[float]', material: 'str | None' = None, transform: 'Scene3DTransformParams | None' = None, glow: 'Glow | None' = None, segments: 'int | None' = None) -> None
```

## Scene3DCylinder

```python
Scene3DCylinder(radius: 'float', z0: 'float', z1: 'float', center: 'Sequence[float] | None' = None, caps: 'bool | None' = None, material: 'str | None' = None, transform: 'Scene3DTransformParams | None' = None, glow: 'Glow | None' = None, segments: 'int | None' = None) -> None
```

## Scene3DTube

```python
Scene3DTube(inner: 'float', outer: 'float', z0: 'float', z1: 'float', material: 'str | None' = None, transform: 'Scene3DTransformParams | None' = None, glow: 'Glow | None' = None, segments: 'int | None' = None) -> None
```

## Scene3DRoundedBox

```python
Scene3DRoundedBox(size: 'Sequence[float]', radius: 'float', center: 'Sequence[float] | None' = None, material: 'str | None' = None, transform: 'Scene3DTransformParams | None' = None, glow: 'Glow | None' = None, segments: 'int | None' = None) -> None
```

## Scene3DTorus

```python
Scene3DTorus(major: 'float', minor: 'float', z: 'float | None' = None, material: 'str | None' = None, transform: 'Scene3DTransformParams | None' = None, glow: 'Glow | None' = None, segments: 'int | None' = None) -> None
```

## Scene3DExtrude

```python
Scene3DExtrude(profile: 'Sequence[Sequence[float]]', z0: 'float', z1: 'float', smooth_deg: 'float | None' = None, material: 'str | None' = None, transform: 'Scene3DTransformParams | None' = None, glow: 'Glow | None' = None, segments: 'int | None' = None) -> None
```

## Scene3DHullExtrude

```python
Scene3DHullExtrude(circles: 'Sequence[Sequence[float]]', z0: 'float', z1: 'float', material: 'str | None' = None, transform: 'Scene3DTransformParams | None' = None, glow: 'Glow | None' = None, segments: 'int | None' = None) -> None
```

## Scene3DLathe

```python
Scene3DLathe(profile: 'Sequence[Sequence[float]]', material: 'str | None' = None, transform: 'Scene3DTransformParams | None' = None, glow: 'Glow | None' = None, segments: 'int | None' = None) -> None
```

## Scene3DCrankThrow

```python
Scene3DCrankThrow(pin_angle_deg: 'float', throw: 'float', pin_radius: 'float', pin_length: 'float', web_thickness: 'float', web_radius: 'float', counterweight_radius: 'float', z: 'float', counterweight_span_deg: 'float | None' = None, material: 'str | None' = None, transform: 'Scene3DTransformParams | None' = None, glow: 'Glow | None' = None, segments: 'int | None' = None) -> None
```

## Scene3DMesh

```python
Scene3DMesh(src: 'str', format: 'MeshFormat', bounds_min: 'Sequence[float]', bounds_max: 'Sequence[float]', geometry: 'Scene3DMeshGeometry | None' = None, material: 'str | None' = None, transform: 'Scene3DTransformParams | None' = None, glow: 'Glow | None' = None, segments: 'int | None' = None) -> None
```

## Scene3DMeshGeometry

```python
Scene3DMeshGeometry(positions: 'Sequence[float]', indices: 'Sequence[int]', normals: 'Sequence[float] | None' = None) -> None
```

Loaded triangles stored on a mesh. `positions` and `normals` are flat XYZ. `indices` is a triangle list. Absent geometry means the mesh file is not loaded.

## Scene3DDrillSection

```python
Scene3DDrillSection(view: 'str', label: 'str | None' = None, note: 'str | None' = None) -> None
```

## Scene3DDrillExploded

```python
Scene3DDrillExploded(assembly: 'str', camera: 'str | None' = None, label: 'str | None' = None, note: 'str | None' = None) -> None
```

## Scene3DDrillFocus

```python
Scene3DDrillFocus(camera: 'str | None' = None, label: 'str | None' = None, note: 'str | None' = None) -> None
```

## Scene3DKinematics

```python
Scene3DKinematics(joints: 'Sequence[Scene3DRevolute | Scene3DSliderCrank | Scene3DFourBar]', rpm: 'float | None' = None, rate: 'float | None' = None, cycle_deg: 'Cycle | None' = None, playing: 'bool | None' = None, rpm_range: 'Sequence[float] | None' = None, firing: 'Scene3DFiring | None' = None) -> None
```

## Scene3DFiring

```python
Scene3DFiring(order: 'Sequence[str]', glow: 'bool | None' = None) -> None
```

## Scene3DRevolute

```python
Scene3DRevolute(id: 'str', parts: 'Sequence[str]', origin: 'Sequence[float] | None' = None, ratio: 'float | None' = None, phase_deg: 'float | None' = None, direction: 'Direction | None' = None) -> None
```

## Scene3DSliderCrank

```python
Scene3DSliderCrank(id: 'str', crank: 'str', rod: 'str', piston: 'str', throw: 'float', rod_length: 'float', pin_phase_deg: 'float', axis_deg: 'float', z: 'float | None' = None, cylinder: 'str | None' = None) -> None
```

## Scene3DFourBar

```python
Scene3DFourBar(id: 'str', ground: 'Sequence[Sequence[float]]', crank_length: 'float', coupler_length: 'float', rocker_length: 'float', crank: 'str', coupler: 'str', rocker: 'str', phase_deg: 'float | None' = None, direction: 'Direction | None' = None, branch: 'Branch | None' = None, z: 'float | None' = None) -> None
```

## Scene3DCamera

```python
Scene3DCamera(az_deg: 'float | None' = None, el_deg: 'float | None' = None, fit: 'str | Scene3DFitAssembly | Scene3DFitParts | None' = None, zoom: 'float | None' = None, target: 'Sequence[float] | None' = None, distance: 'float | None' = None) -> None
```

## Scene3DFitAssembly

```python
Scene3DFitAssembly(assembly: 'str') -> None
```

## Scene3DFitParts

```python
Scene3DFitParts(parts: 'Sequence[str]') -> None
```

## Scene3DView2D

```python
Scene3DView2D(id: 'str', title: 'str', view_box: 'Sequence[float]', elements: 'Sequence[object]', subtitle: 'str | None' = None, camera: 'str | None' = None, callouts: 'Sequence[Scene3DCallout] | None' = None, title_block: 'Sequence[str] | None' = None) -> None
```

## Scene3DPolygon

```python
Scene3DPolygon(points: 'Sequence[Sequence[float]]', node: 'str | None' = None, follow: 'str | None' = None, style: 'Style | None' = None) -> None
```

## Scene3DPath

```python
Scene3DPath(subpaths: 'Sequence[Sequence[Sequence[float]]]', node: 'str | None' = None, follow: 'str | None' = None, style: 'Style | None' = None) -> None
```

## Scene3DCircle

```python
Scene3DCircle(center: 'Sequence[float]', r: 'float', node: 'str | None' = None, follow: 'str | None' = None, style: 'Style | None' = None) -> None
```

## Scene3DLine

```python
Scene3DLine(from_: 'Sequence[float]', to: 'Sequence[float]', node: 'str | None' = None, follow: 'str | None' = None, style: 'Style | None' = None) -> None
```

## Scene3DPolyline

```python
Scene3DPolyline(points: 'Sequence[Sequence[float]]', node: 'str | None' = None, follow: 'str | None' = None, style: 'Style | None' = None) -> None
```

## Scene3DGroup

```python
Scene3DGroup(children: 'Sequence[object]', node: 'str | None' = None, follow: 'str | None' = None, style: 'Style | None' = None) -> None
```

## Scene3DDimension

```python
Scene3DDimension(from_: 'Sequence[float]', to: 'Sequence[float]', text: 'str', text_at: 'Sequence[float] | None' = None, text_rotate_deg: 'float | None' = None, node: 'str | None' = None, follow: 'str | None' = None, style: 'Style | None' = None) -> None
```

## Scene3DArcDimension

```python
Scene3DArcDimension(center: 'Sequence[float]', radius: 'float', from_deg: 'float', to_deg: 'float', text: 'str', text_at: 'Sequence[float] | None' = None, node: 'str | None' = None, follow: 'str | None' = None, style: 'Style | None' = None) -> None
```

## Scene3DText

```python
Scene3DText(at: 'Sequence[float]', text: 'str', size: 'float | None' = None, anchor: 'Anchor | None' = None, weight: 'Weight | None' = None, rotate_deg: 'float | None' = None, bind: 'Bind | None' = None, node: 'str | None' = None, follow: 'str | None' = None, style: 'Style | None' = None) -> None
```

## Scene3DCallout

```python
Scene3DCallout(text: 'str', anchor: 'Sequence[float]', label: 'Sequence[float]', side: 'Side | None' = None, nodes: 'Sequence[str] | None' = None, sub: 'str | None' = None) -> None
```

## Scene3DCounterpart

```python
Scene3DCounterpart(part: 'str', view: 'str', nodes: 'Sequence[str]', role: 'Role | None' = None, note: 'str | None' = None) -> None
```

## Scene3DCounterpartMap

```python
Scene3DCounterpartMap(entries: 'Sequence[Scene3DCounterpart]') -> None
```

## ValidateScene3D

```python
ValidateScene3D(scene, node='node', timeout=60)
```

Scene3D builds a plain DiagramEngineScene3D record. ValidateScene3D returns validator errors and does not raise. See [scene3d](SCENE3D.md).

## ImportScene3DMesh

```python
ImportScene3DMesh(path, format=None, scale=1, buffers=None, node='node', timeout=60)
```

Reads a glTF 2.0, GLB, or tessellated STEP file and returns the mesh, triangle count, unsupported features, source unit, unit basis, and scale. `src` on the mesh is the path string passed by the caller. An omitted format is inferred from `.glb`, `.gltf`, `.step`, or `.stp`. `scale` multiplies positions and defaults to 1. `buffers` maps a glTF buffer URI to bytes or a filesystem path. Compile does not read `src` again. Exact B-rep, NURBS, and CSG are not converted. A file that yields no triangles raises.

## Return values

Node and Edge return native records; *Params and Port return typed configuration records. Diagram, Open, Update and Rename return validated detached native documents. Inspect returns a detached element or {id, nodes, edges, document}. Save/Export write local files; Code returns readable source; Render/Assets return embeddable executable HTML; Discover returns public signatures.

Host Update appends new node/edge identities through nodes/edges; existing identities require target. Browser Update replaces explicitly supplied arrays. Use source_id/target_id for endpoint editing. R/Python Update does not contact a live mount. See [the full contract](CONTRACT.md).

## Selection and caption assistance in 5.0

In the browser, select multiple objects and use **Edit selection**. Check only the scalar fields to change; mixed unchecked fields remain independent. Apply validates the whole transaction and refuses stale revisions. The full single-object inspector remains the interface for identities, ports, metadata and complete records.

`component.SeparateCaptions(ids = null)` explicitly separates selected edge captions, or all when omitted. It uses existing EdgeParams offsets, commits through the existing undo/revision lifecycle and reports moved/unresolved counts in the editor. Its canonical offsets reconstruct through R/Python Code. There is no automatic re-layout on loading.

Group retains a common parent lane; Ungroup handles nested selected groups while preserving surviving objects' world coordinates. Selecting an ancestor and its descendant for Group/Align/Arrange refuses rather than distorting geometry.

## Reader presentation in 5.1

`Render(document, assets=True, mode="author")` and `Export(document, path, format=None, mode="author")` expose explicit author/reader configuration in Python; R uses TRUE/NULL equivalents. Non-author mode applies only to HTML export. `Discover()` and installed signatures/help include mode. See [the reader and host contract](READER-MODE.md) for native Mode switching, inspection, selection events and trusted Update semantics.

## Explicit layout and route assistance in 5.2

Browser `component.Layout(ids=null, fixed=[])` extends the existing explicit layout transaction. Fixed IDs must be distinct known siblings in the selected set. With `ids=null`, their whole sibling set is arranged. Anchor NodeParams stay exact, including nested group context; unrelated nodes and supplied metadata remain unchanged. Selected descendants of fixed groups remain in their authored context. Invalid mixed-parent anchors refuse. `Undo`/`Redo` apply normally. Use `FitContainers` explicitly if new sibling bounds exceed an authored container.

`component.Routing()` is a read-only diagnostic returning each orthogonal edge's typed `id`, SVG `path`, `collisions`, and `selfLoop`. The count is intersecting segment/obstacle pairs, not distinct obstacles. Automatic orthogonal self-loops are included when their routes can be assessed. It does not mutate native data, selection or history. The folded **Align & layers** menu exposes both route checking and **Arrange around selection**. See [bounded routing](GRAPH-AUTHORING.md).


## Technical diagrams and explicit compound layout in 6.0

`NodeContentParams(kind, details, footer, stereotype)` is shared by R, Python and the visual inspector. Technical compartments are literal supplied text, not executable methods or inferred database relationships. Omitted geometry receives bounded content-aware dimensions; explicit NodeParams remains caller-owned. Prepared Polars/data.table columns `kind`, `details`, `footer` and `stereotype` map to this record.

`Arrange(document, ids=None, fixed=(), LayoutParams=None, node="node", timeout=60)` (R uses NULL and character vectors) explicitly requests layout. `LayoutParams(algorithm="elk-layered")` uses the bundled ELK compound solver with nested groups, named ports, captions and four directions. Existing dagre/grid remain available. Browser `await component.Layout(ids, fixed)` uses a dedicated worker for ELK and commits one undoable result only if the revision is still current and editing remains authorized. Save/Open never invokes layout. CSP must permit blob workers; blocked workers refuse without a fallback that freezes the UI.

`Import(path, format=None, preserve=True, node="node", timeout=60, page=None)` imports supported literal diagrams.net, Mermaid, DOT, and VSDX subsets. VSDX accepts one named page per native document. R uses NULL/TRUE. The hash-bound native companion preserves exact DiagramEngine records; changed visible source refuses until callers explicitly choose `preserve=False`. This is integrity checking, not authentication. Browser Import and Mermaid/DOT/draw.io Export are asynchronous. Read the exact grammar/refusal boundaries in [technical diagramming](TECHNICAL-DIAGRAMMING.md).

Optional `diagramengine[agent]` provides the official MCP stdio transport on Python 3.11+, with schema-described tools through `python -m diagramengine --workspace PATH mcp`. The MCP `tools/list` response gives the installed operations and their input schemas. For a batch connection edit, pass complete native edge records from `diagram_edge` to `diagram_update(edges=...)` and identify replaced connectors by their typed IDs in `remove_edges`. No network listener or persistent second document store is introduced. Paths are confined to the explicit workspace; this is not a formal hostile-process sandbox.


### Flowchart stencils

The shape argument to NodeParams accepts terminator, input-output, subprocess, internal-storage, preparation and off-page. The editor palette shows their geometry. They support labels, node styles, ports, native Save/Open and shape replacement. The browser and SVG anchor ports to the drawn contour. PowerPoint uses corresponding editable DrawingML flowchart presets and their fixed connection sites. Arbitrary authored port offsets remain exact in the native companion. DiagramEngine stencils render their native geometry in HTML, SVG and PowerPoint. Uncompressed draw.io uses the corresponding native flowchart styles. Literal import retains the shape family, node bounds, topology and supported waypoints. It maps target-specific size and perimeter options to DiagramEngine defaults. Mermaid exports native shapes for terminal, data input/output, subprocess, internal storage and preparation. DOT exports native parallelogram, hexagon and inverse-house geometry and a rounded terminal box. Other flowchart nodes may appear as rectangles. Both formats preserve exact native shapes in the companion. Cloud, Manual input and Manual operation also appear in the editor palette and accept the same style and port parameters. Try the [R](../examples/deployment-stencils.R) and [Python](../examples/deployment-stencils.py) deployment examples.

### Remove a step and compact its lane

RemoveStep(..., compact=True) reconnects the declared ports and closes the resulting gap along the forward aligned lane. In R use compact=TRUE. The same option is available through the **Remove step and compact lane** context action and diagram_remove_step. Off-lane branches retain their nodes and exact link records. Shared destinations, ambiguous aligned branches, backward links and fixed obstacles can prevent compaction. The default removal keeps the remaining geometry. Both actions are one Undo step.

### Resize and make room

ResizeNode(document, node_id, width, height, make_room=False, fixed=()) keeps the resized node in place. With make_room enabled, it moves only newly obstructed siblings and leaves other nodes, typed connections, caption offsets and manual waypoints unchanged. In R use make_room=TRUE and a list for fixed identities. If the selected node or an affected sibling cannot fit, a fixed sibling would need to move, or shrinking a group would clip its children, the operation refuses without an edit. In the editor set width or height in Properties and choose **Apply size and make room**. Ordinary Apply properties and direct resize keep the existing authored placement behavior. MCP exposes diagram_resize_node.

### Radial trees

Use `Arrange(document, LayoutParams=LayoutParams(algorithm="elk-radial"))` in Python or R for a single rooted directed tree of sibling shapes. Each depth forms a ring around the root. `ids` scopes the operation to siblings within one container, and `fixed` may hold the root identity. DiagramEngine preserves connectors and labels and refuses moves that would change endpoints of authored waypoint routes. If the diagram cannot fit around a fixed root or inside its group, enlarge the container or choose a smaller region. Radial placement leaves existing node sizes, group dimensions, edge routing, and caption offsets in place. The layout reads existing relationships. It does not infer hierarchy, causality, or chronology.


### Arrange a region without moving its neighbors

Select sibling shapes and choose **Arrange selection**, or pass their identities in ids to Arrange. The solver repositions the selected shapes, keeping the layout together where there are no fixed anchors. It preserves unselected siblings, group header and padding, and authored connector offsets. Use **Arrange around selection** or the fixed argument to keep explicit anchors and arrange the remaining siblings. An arrangement that cannot fit in the current container refuses atomically. Enlarge the group, select a different region, or explicitly arrange the whole diagram.

### Make room along a process lane

Use InsertStep with make_room enabled on an aligned, directed connection within a lane. The operation moves only the shapes needed to make space, following at most one forward continuation on the same centerline and in the same container. Off-lane branches retain their positions, records and attachments. Shared destinations, ambiguous aligned branches, backward aligned connections and obstructed moves still refuse. Choose the editor's **Insert step and make room** action for the same transaction with one Undo.

### Connector waypoints

In the editor, right-click a connector and choose **Add waypoint here**. With a connector selected, its inspector also offers **Add waypoint**, which places a point midway along its longest anchor-to-anchor leg. Drag a numbered handle, or focus it and use the arrow keys. Shift multiplies the keyboard step by ten. Delete removes the focused waypoint. Grid snapping follows the document's existing layout setting. Each completed edit is one Undo step.

Use ordered diagram-world coordinate pairs in EdgeParams. A connector can have up to 64 pairs, with each coordinate between -1,000,000 and 1,000,000. Clear the points to resume automatic routing. Ordinary node movement keeps manual points fixed while the port endpoints and automatic segments adjust.

R:

    route <- Edge("handoff", "prepare", "review",
      EdgeParams = EdgeParams(
        routing = "orthogonal",
        waypoints = list(c(245, 92), c(390, 92))
      ))

Python:

    route = Edge("handoff", "prepare", "review",
        EdgeParams=EdgeParams(
            routing="orthogonal",
            waypoints=[(245, 92), (390, 92)],
        ),
    )

Use Update with kind="edge" and a complete EdgeParams value to modify an existing connector. MCP exposes the same pairs in diagram_edge and diagram_update. Orthogonal routing can detour between fixed points. A point inside an obstacle may leave reported intersections. Straight routing uses line segments, and curved routing interpolates through the points.

When a single group moves rigidly, a completed pointer or keyboard move also moves the waypoints of connectors entirely inside the group. External waypoints stay at their authored world coordinates.

Browser SVG uses the displayed route. PowerPoint emits native attached connectors. Three- and five-segment orthogonal routes can map to native adjustable geometry. Other manual routes keep their exact points in the .diagram.json companion, with the native slide connector using its preset route. The embedded PowerPoint object map identifies native-orthogonal or companion-only geometry for edges with waypoints. Office can recalculate native bends when editing endpoints. The uncompressed draw.io export writes document-coordinate waypoints. Literal draw.io import also translates group-local waypoints from connectors inside a group. DOT and Mermaid preserve manual points through the native companion.


When resolving an imported display label, use the native node records returned by `Import` or `Open` to get the typed ID in one pass. Imported labels may retain source whitespace, including line breaks from Visio. Normalize only the lookup text when appropriate and require a unique match before editing. Pass the ID to `Update(target=..., label=...)`. `Rename` changes identity.

## BPMN process exchange

`Import(path, format="bpmn")` and `Export(document, path, format="bpmn")` accept the supported literal BPMN process and diagram geometry. `ValidateBpmn(document, node="node", timeout=60)` checks the supported structural contract without changing the document. See the [BPMN guide](BPMN.md).

## TraceBpmn

Use `TraceBpmn(document, start, decisions, task_times, max_events)` to inspect a deterministic process scenario. Omit `start` for a process with one start. Use `BpmnDecision(gateway, flows, occurrence)` to declare the outgoing flow IDs for a gateway visit and `BpmnTaskTime(task, milliseconds)` to supply exact elapsed time. The optional event limit defaults to 2,000. See the [supported trace semantics and examples](BPMN.md#trace-a-supplied-scenario).
