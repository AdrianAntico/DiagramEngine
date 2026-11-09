# DiagramEngine

Create diagrams in R or Python, edit them visually, and export readable code that reconstructs the edited result.

![Installed DiagramEngine architecture editor](images/hierarchy-3-panel.png)

A standalone React Flow editor with typed nodes, connections, nested containers, ports, geometry, styles and metadata. Drag, resize, connect, inspect, group, arrange, undo and save directly in the canvas. The same native document powers both language packages and browser editing.

[Quick start](#quick-start) | [Visual editing](#visual-editing) | [Code round trips](#code-round-trips) | [API reference](../../API.md) | [Embedding](../../CONTRACT.md#retained-editing) | [Qualification](../../qualification/PRODUCT-EXCELLENCE-3.md) | [Limits](#current-limits)

## Readable code and assisted layout

`Code(diagram)` now returns concise public constructors. It omits equal defaults while keeping exact identities, manual geometry, inheritance choices, ports, metadata and overrides. Use `Code(diagram, mode="complete")` for an explicit listing of every field. Both modes reconstruct the same native document. The editor's Code mode selector controls its preview and source downloads.

Choose **Fit labels** to enlarge selected nodes (including a selected group's descendants) for their text, then **Arrange** to place them. These are explicit geometry changes; ordinary updates preserve manual positions. Dagre receives measured caption sizes. Caption offsets are stored in `EdgeParams(label_offset_x=..., label_offset_y=...)`: drag a caption to move it, double-click to edit its text, or use the inspector. Offsets follow the route midpoint and survive code export, Save/Open and native PowerPoint export. Native Office routes still approximate browser routes.

## Substantial examples

These are installed, browser-edited diagrams. Each self-contained program reconstructs the edited native document and exports HTML plus editable PowerPoint. Supplied workflow relationships are illustrative, not scientific findings.

| Example | Python | R |
|---|---|---|
| Publication service architecture | [Program](../../../examples/architecture-3.py) | [Program](../../../examples/architecture-3.R) |
| Review, revision and publication flow | [Program](../../../examples/process-3.py) | [Program](../../../examples/process-3.R) |
| Nested product capability map | [Program](../../../examples/hierarchy-3.py) | [Program](../../../examples/hierarchy-3.R) |
| Dense delivery dependencies | [Program](../../../examples/dependency-3.py) | [Program](../../../examples/dependency-3.R) |

<details><summary>Architecture, process and dependency editor screenshots</summary>

![Architecture editor](images/architecture-3-panel.png)
![Process editor](images/process-3-panel.png)
![Dependency editor](images/dependency-3-panel.png)

</details>

## Visual authoring 2.0

Drag a shape onto the canvas or into a container. Double-click a label to edit it. Choose connection endpoints before creating a relationship; default handles follow the requested layout direction. Apply properties keeps the current selection.

Arrange now lays out nested groups from the inside out and fits their bounds. Arrange selection targets sibling nodes; Fit containers preserves their world positions. Copy/paste includes descendants and internal edges with fresh identities. Alignment, equal-gap distribution, visual guides, layering and undo remain explicit authoring operations.

| Installed example | Reproduce in Python | Reproduce in R |
|---|---|---|
| Service architecture | [Program](../../../examples/architecture-2.py) | [Program](../../../examples/architecture-2.R) |
| Review process | [Program](../../../examples/process-2.py) | [Program](../../../examples/process-2.R) |
| Dependency hierarchy | [Program](../../../examples/hierarchy-2.py) | [Program](../../../examples/hierarchy-2.R) |
| Analytical workflow | [Program](../../../examples/analytical-workflow-2.py) | [Program](../../../examples/analytical-workflow-2.R) |

<details><summary>See the process, hierarchy and grouped workflow editors</summary>

![Process editor](images/authoring-process.png)
![Hierarchy editor](images/authoring-hierarchy.png)
![Analytical workflow editor](images/authoring-workflow.png)

</details>

Use `NodeStyleParams(radius=18)`, `ThemeParams(node_background="#193441", selection_color="#67d9dc")`, `LayoutParams(fit_groups=True, padding=28, header=40)` and `EditorParams(palette=True, grid_visible=True, guides=True)` in Python; use `TRUE` in R. [Discover](../../API.md) exposes every actual signature. These settings round-trip through code, JSON and the visual inspector.

On a short phone-width browser, Properties opens a scrollable overlay; toggle it to work on the full canvas. Save the edited JSON, then use installed R/Python `Open` and `Export(..., "diagram.pptx")` for native editable PowerPoint. The browser export menu does not generate PowerPoint. [Fidelity limits](../../POWERPOINT.md) remain explicit; Office edits are not reverse-imported.

## Quick start

Install the private source with `python -m pip install .` or `R CMD INSTALL .` from this repository. R requires jsonlite/htmltools; prepared tables optionally use Polars or data.table. Browser assets are bundled; consumers do not need Node.js, React, Shiny or an external asset server.

<details open>
<summary>Python: create two nodes, connect them, open the editor</summary>

```python
from diagramengine import Diagram, Node, Edge, Export

diagram = Diagram(
    nodes=[Node("source", "Supplied observations"), Node("review", "Review")],
    edges=[Edge("relationship", "source", "review", "declared")],
    title="A review process",
)
Export(diagram, "diagram.html")
```

Open `diagram.html` in a trusted browser. In a trusted notebook, `Render(diagram)` returns displayable HTML.

</details>

<details>
<summary>R: the equivalent native authoring workflow</summary>

```r
library(DiagramEngine)

diagram <- Diagram(
  nodes = list(
    Node("source", "Supplied observations"),
    Node("review", "Review")
  ),
  edges = list(Edge("relationship", "source", "review", "declared")),
  title = "A review process"
)
Export(diagram, "diagram.html")
```

`Render(diagram)` returns htmltools HTML for a trusted host or viewer. The editor runs without a Shiny server.

</details>

## Visual editing

Start with `Diagram()` for a blank canvas. Use **Add node**, then edit its label, shape, dimensions, style or metadata in the inspector. Draw connections between handles or use **Add connection** and choose its endpoints. Connections expose routing, direction, ports, arrowheads and appearance.

- Drag nodes and resize with native handles. Shift-click selects multiple objects.
- Group/ungroup and duplicate complete containers; use Align & layers for alignment, distribution and ordering.
- Arrange explicitly applies Dagre or grid layout. Manual geometry persists until you request a layout change.
- Pan with right-drag, zoom or Fit, then save the authored viewport.
- Undo/redo restores structural and property edits. The Properties button keeps the inspector reachable when toolbar preferences change.
- The inspector scrolls independently. On narrow screens it overlays the canvas; toggle Properties to return to the full canvas.

![A diagram created from a blank canvas](images/editor-ink.png)

The screenshot shows actual blank-canvas creation, native connection drawing, resizing, grouping. Complete containers can also be duplicated and arranged.

## Code round trips

The editor's **Export > Python/R** produces readable Node, Edge and named *Params constructors, including geometry, styles, ports, metadata and view preferences. Execute the downloaded program to create `diagram` again. Export > JSON preserves the native editable model; Open restores it.

<details>
<summary>Targeted edits, typed customization, persistence and code export</summary>

```python
from diagramengine import (
    Diagram, Node, Edge, NodeParams, NodeStyleParams,
    ThemeParams, Update, Inspect, Save, Open, Code, Export,
)

diagram = Diagram(
    nodes=[
        Node("source", "Supplied observations", NodeParams=NodeParams(x=30, y=60)),
        Node("review", "Review", NodeParams=NodeParams(x=340, y=60)),
    ],
    edges=[Edge("relationship", "source", "review")],
    ThemeParams=ThemeParams(mode="ink", accent="#67d9dc"),
)
diagram = Update(
    diagram,
    target="review",
    label="Reviewed observations",
    NodeStyleParams=NodeStyleParams(fill="#224455", color="#ffffff"),
)
assert Inspect(diagram, "review")["NodeParams"]["x"] == 340
Save(diagram, "diagram.json")
restored = Open("diagram.json")
Export(restored, "reconstructed.py")
Export(restored, "reconstructed.R")
Export(restored, "reconstructed.html")
```

```r
library(DiagramEngine)

diagram <- Diagram(
  nodes = list(
    Node("source", "Supplied observations", NodeParams = NodeParams(x = 30, y = 60)),
    Node("review", "Review", NodeParams = NodeParams(x = 340, y = 60))
  ),
  edges = list(Edge("relationship", "source", "review")),
  ThemeParams = ThemeParams(mode = "ink", accent = "#67d9dc")
)
diagram <- Update(
  diagram,
  target = "review",
  label = "Reviewed observations",
  NodeStyleParams = NodeStyleParams(fill = "#224455", color = "#ffffff")
)
stopifnot(Inspect(diagram, "review")$NodeParams$x == 340)
Save(diagram, "diagram.json")
restored <- Open("diagram.json")
Export(restored, "reconstructed.R")
Export(restored, "reconstructed.py")
Export(restored, "reconstructed.html")
```

Configurations replace complete typed records. Label-only updates preserve geometry. R/Python Update returns a new native document; a mounted browser uses its component.Update method. The [contract](../../CONTRACT.md) explains these distinct host boundaries and full-array replacement semantics.

</details>

## Prepared tables and nested diagrams

`Diagram(nodes, edges)` accepts prepared **Polars** tables in Python and **data.table** in R. Node columns include id, label and NodeParams fields; edge columns include id, source, target, label. Extra columns become supplied metadata. An explicit metadata column must contain objects; conflicting keys refuse. Typed constructors expose full styling and ports.

Set a group node's `NodeParams(shape="group")`, then give children its ID through `NodeParams(parent=...)`. Child positions are relative to the container. IDs remain typed: numeric `1` and string `"1"` are different nodes. Use Rename to update references deliberately.

Flowcharts, architecture diagrams, dependency graphs, hierarchies, process maps, declared causal DAGs and general networks share this model. DiagramEngine validates structure; it does not infer causality, execute nodes or perform scientific analysis. Preserve precision-sensitive supplied quantities as metadata strings.

Runnable complete examples: [Python architecture](../../../examples/architecture.py), [R architecture](../../../examples/architecture.R). Both reconstruct the same native diagram.

## Public operations

| Purpose | Public operations |
|---|---|
| Author | Diagram, Node, Edge, Port |
| Configure | NodeParams, NodeStyleParams, EdgeParams, EdgeStyleParams, ImageParams, ThemeParams, LayoutParams, EditorParams, InteractionParams, ViewportParams |
| Inspect/edit | Inspect, Update, Rename, Discover |
| Persist | Save, Open, Code, Export |
| Display/embed | Render, Assets |

`Discover()` lists actual installed signatures. The [API reference](../../API.md), native R help and Python signatures expose explicit arguments and valid shape/routing choices. [AGENTS.md](../../../AGENTS.md) and the focused [diagram-authoring skill](../../../skills/diagram-authoring/SKILL.md) support agent workflows.

## Embedding and design

Load Assets once and embed multiple Render fragments with `assets=False` / `assets=FALSE`. Each mount has independent state, selection, history and a retained React Flow instance. The component exposes targeted revision-checked Update and change events. [See the full embedding contract](../../CONTRACT.md).

ThemeParams supports paper/ink plus explicit background, foreground, accent, muted, grid and font tokens. A report host can supply its existing design tokens directly. Per-object styles retain priority. There is no dependency on another ecosystem package or global theme registration.

## Exports

| Format | Result |
|---|---|
| JSON | Editable native diagram |
| R/Python | Readable public constructors reproducing the native document |
| HTML | Self-contained interactive editor |
| SVG | Static vector diagram through the browser export menu/API |
| PNG | Static raster through the browser export menu/API; inline images supported |
| PowerPoint | Native editable shapes, text, groups and connectors through installed R/Python Export |

SVG/PNG use the existing browser routing implementation. Host Export writes JSON, HTML, editable PowerPoint (`.pptx`) or readable code; it directs SVG/PNG requests to the browser. Keep JSON or code for DiagramEngine editing.

## Editable PowerPoint

Use the same installed API in R and Python: `Export(diagram, "diagram.pptx")`. R additionally needs the optional **zip** package (`install.packages("zip")`); Python uses its standard library. PowerPoint is not required to export.

![Actual PowerPoint rendering of native diagram objects](images/powerpoint-native.png)

[Download the Python export](../../examples/editable-architecture-python.pptx) or [the R export](../../examples/editable-architecture-r.pptx). Both were opened and rendered in Microsoft PowerPoint; text, fill and position edits were saved successfully. These are native shapes, text, nested groups and connectors, not a slide-sized image. [Executable Python example](../../../examples/powerpoint.py) / [R example](../../../examples/powerpoint.R).

Export also writes a `.diagram.json` companion containing the original native document. The full original document, exact metadata and typed identity-to-object mapping are embedded in `customXml/item1.xml`. This retains the original source; it does **not** import subsequent PowerPoint edits. Native connector routing and font metrics can differ from the browser. Native connectors retain endpoint references across nested groups; custom ports approximate native side sites. Edge labels are independent editable text boxes. Inline PNG/JPEG are editable picture objects, stretched to node bounds; other/remote images refuse. Office may remove the embedded XML on save; keep the automatically written companion. See the [export contract](../../POWERPOINT.md).

The identical 1,000-node/999-edge R workload measured **1.14 to 0.52 s** construction, **7.92 to 2.77 s** HTML export, and **24.02 to 6.78 s** for 20 immutable label updates. Saved native JSON was byte-identical. These are scoped local measurements, not general performance guarantees. [Current verification](../../qualification/POWERPOINT-PERFORMANCE.md).

## Current limits

Initial verification covers installed Python 3.12, Windows R 4.5.2 and Chrome. Other platforms/browsers and full accessibility certification remain unqualified. Native values are finite JSON; browser serialization does not preserve the textual spelling of signed zero. Use exact supplied strings for those quantities. Group dimensions remain authored; Arrange can require resizing a container. Images accept inline raster data or explicit HTTPS URLs; PNG refuses external images. SVG font fallback/wrapping can differ from editor CSS. Undo history and selection are session state, while document properties and viewport persist.

[Detailed limitations and reproducible evidence](../../qualification/POWERPOINT-PERFORMANCE.md) | [Architecture and library comparison](../../ARCHITECTURE.md) | [Native model/security contract](../../CONTRACT.md)

## Development

`npm ci && npm run build` reproduces paired R/Python assets. Run `python -m unittest discover -s tests -v`, `Rscript tests/native.R` with the installed package and `DIAGRAMENGINE_EVIDENCE` set to an existing external output directory, and `node tests/model.mjs <architecture.json>`. Maintained Chrome drivers are in tests/browser_*.js; their fixture/output directory is external to source. Build/install identity and actual browser evidence are recorded with the qualification report.

This repository is private. See [LICENSE](../../../LICENSE); third-party software notices ship with both packages.
