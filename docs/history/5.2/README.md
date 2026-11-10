# DiagramEngine

Create diagrams in R or Python, edit them visually, and export readable code that reconstructs the edited result.

![DiagramEngine 5.2: system architecture in native reader mode](../../../docs/images/architecture-52-reader.png)

A standalone React Flow editor with typed nodes, connections, nested containers, ports, geometry, styles and metadata. Drag, resize, connect, inspect, group, arrange, undo and save directly in the canvas. The same native document powers both language packages and browser editing.

[Quick start](#quick-start) | [Visual editing](#visual-editing) | [Code round trips](#code-round-trips) | [API reference](../../../docs/API.md) | [Embedding](../../../docs/CONTRACT.md#retained-editing) | [Verification](../../../docs/qualification/GRAPH-AUTHORING-5.2.md) | [Limits](#current-limits)

## Explicit graph arrangement and routing in 5.2

**Arrange around selection** holds selected sibling nodes or groups at their exact authored positions and arranges their siblings around them. It is one reversible operation; Save/Open never runs layout. Existing LR/RL/TB/BT directions, nested Dagre layout, alignment, distribution and Fit containers remain available.

Orthogonal connectors now inspect nearby supplied geometry, support outward backward/vertical port stubs, and separate parallel routes using stable supplied edge order. The live editor, SVG, Fit and caption assistance share this routing path. Open **Align & layers ? Check connector routes** to report unresolved obstacle crossings. This is bounded assistance, not a universal crossing-free router.

![Installed orthogonal routes and explicitly separated captions](../../../docs/images/routing-separated-52.png)

<details><summary>Before 5.1: the identical supplied obstacle witness</summary>

![Actual installed 5.1 routes crossing the supplied obstacle](../../../docs/images/routing-before-52.png)

The 5.2 image above uses the new routes and an explicit Separate captions operation; neither operation changes supplied node geometry or relationships.

</details>

[Routing example (Python)](../../../examples/routing-52.py) ? [Routing example (R)](../../../examples/routing-52.R) ? [Layout and routing contract](../../../docs/GRAPH-AUTHORING.md)

<details><summary>Browser operations: keep anchors, inspect routes, and undo</summary>

```javascript
const component = document.querySelector("[data-de-mount]").diagramEngine;
const fixed = [component.Save().nodes[0].id];
component.Layout(null, fixed); // arrange siblings; preserve these exact positions
component.Routing();          // supplied edge IDs and bounded crossing diagnostics
component.SeparateCaptions(); // explicit caption-offset edit, independently undoable
component.Undo();
```

Both R and Python export the same native document and editor. Resulting geometry reconstructs through either language's `Code()` and persists in `Save()`; anchors are operation arguments, not a second persistent layout policy. [Actual browser workflow](../../../tests/browser_graph52.js).

</details>

## Author and reader experiences

Use `Render(diagram, mode="reader")` for an interactive presentation without authoring tools, or `Export(diagram, "reader.html", mode="reader")` for standalone reading. R uses the same named parameter. Zoom, pan, Fit/Home, typed selection and accessible supplied-content inspection remain available; native editing is disabled. A trusted host switches the retained instance with `component.Mode("author")` / `component.Mode("reader")`. Reader exploration does not overwrite saved diagram data or the authored viewport. [Reader API and ReportIntelligence contract](../../../docs/READER-MODE.md).

### Advanced visual authoring

Select several objects, open **Edit selection**, and change only the checked fields. Mixed fills remain independent when you apply a shared border or typography. Invalid batches refuse atomically. Group siblings within a process lane without lifting them out of their container; ungroup nested selections while preserving world positions.

The contextual strip stays in place when selection changes, so the canvas no longer jumps between clicks. Reconnect native edge handles, edit labels directly, align, distribute, duplicate, reorder and undo through the same canonical document.

**Separate captions** explicitly adjusts conflicting caption offsets. It preserves nodes and relationships and reports unresolved collisions; manual geometry stays unchanged until you request an operation. [Authoring and verification](../../../docs/qualification/GRAPH-AUTHORING-5.2.md).

## Current gallery

Actual installed 5.2 readers and editors, reconstructed from browser-edited code using the public R/Python packages. All relationships are illustrative supplied structure, not scientific findings. Every program writes native JSON, standalone HTML and editable PowerPoint.

| Example | Python | R |
|---|---|---|
| Multi-stage system architecture | [Program](../../../examples/architecture-52.py) | [Program](../../../examples/architecture-52.R) |
| Multi-lane review and publication process | [Program](../../../examples/process-52.py) | [Program](../../../examples/process-52.R) |
| Nested capability dependency hierarchy | [Program](../../../examples/hierarchy-52.py) | [Program](../../../examples/hierarchy-52.R) |
| Supplied scientific review workflow | [Program](../../../examples/scientific-52.py) | [Program](../../../examples/scientific-52.R) |

<details><summary>Multi-lane process, dependency hierarchy and scientific workflow - installed 5.2</summary>

![Multi-lane review and publication process](../../../docs/images/process-52-reader.png)
![Nested capability dependency hierarchy](../../../docs/images/hierarchy-52-reader.png)
![Supplied scientific review workflow](../../../docs/images/scientific-52-reader.png)

</details>

<details><summary>Author the architecture and explore the process on a phone</summary>

![Architecture authoring in 5.2](../../../docs/images/architecture-52-author.png)
![Process reader on a phone](../../../docs/images/process-52-phone.png)

</details>

[Reusable templates and typed styles](../../../examples/authoring5.py) build the initial fixtures. The examples above reconstruct their manually edited final documents. [Versioned 5.1 documentation](../../../docs/history/5.1/README.md), [5.0 documentation](../../../docs/history/5.0/README.md), [4.0 documentation](../../../docs/history/4.0/README.md) and [3.0 documentation](../../../docs/history/3.0/README.md) retain previous galleries and measurements.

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
Export(diagram, "reader.html", mode="reader")
```

Open `diagram.html` to author or `reader.html` to explore in a trusted browser. In a trusted notebook, `Render(diagram)` returns displayable HTML.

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
Export(diagram, "reader.html", mode = "reader")
```

`Render(diagram)` returns htmltools HTML for a trusted host or viewer. Both presentations run without a Shiny server.

</details>

## Visual editing

Start with `Diagram()` for a blank canvas. Use **Add node**, then edit its label, shape, dimensions, style or metadata in the inspector. Draw connections between handles or use **Add connection** and choose its endpoints. Connections expose routing, direction, ports, arrowheads and appearance.

- Drag nodes and resize with native handles. Shift-click selects multiple objects.
- Group/ungroup and duplicate complete containers; use Align & layers for alignment, distribution and ordering. Nested sibling grouping retains its parent lane.
- Use Edit selection for partial-field batch changes; only checked fields change. Reload after another revision before applying.
- Separate captions is explicit and undoable. Select edges to limit its scope, or clear selection to process all captions.
- Arrange explicitly applies Dagre or grid layout. Manual geometry persists until you request a layout change.
- Pan with right-drag, zoom or Fit, then save the authored viewport.
- Undo/redo restores structural and property edits. The Properties button keeps the inspector reachable when toolbar preferences change.
- The inspector scrolls independently. On narrow screens it overlays the canvas; toggle Properties to return to the full canvas.

![Mixed-value selection inspector with independently preserved fills](../../../docs/images/bulk-selection-5.png)

Each object's full typed properties remain available in its single-object inspector. Batch editing changes supported common scalar fields, while identities, ports and metadata remain individual edits.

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

Configurations replace complete typed records. Label-only updates preserve geometry. R/Python Update returns a new native document; a mounted browser uses its component.Update method. The [contract](../../../docs/CONTRACT.md) explains these distinct host boundaries and full-array replacement semantics.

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

`Discover()` lists actual installed signatures. The [API reference](../../../docs/API.md), native R help and Python signatures expose explicit arguments and valid shape/routing choices. [AGENTS.md](../../../AGENTS.md) and the focused [diagram-authoring skill](../../../skills/diagram-authoring/SKILL.md) support agent workflows.

## Embedding and design

Load Assets once and embed multiple Render fragments with `assets=False` / `assets=FALSE`. Each mount has independent state, selection, history and a retained React Flow instance. The component exposes targeted revision-checked Update and change events. [See the full embedding contract](../../../docs/CONTRACT.md).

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

![DiagramEngine 5.2 multi-lane process rendered in Microsoft PowerPoint](../../../docs/images/powerpoint-52.png)

[Download the Python process export](../../../docs/examples/process-52-python.pptx) or [the R process export](../../../docs/examples/process-52-r.pptx), with their [Python companion](../../../docs/examples/process-52-python.diagram.json) / [R companion](../../../docs/examples/process-52-r.diagram.json). All eight flagship R/Python exports were opened, rendered and individually edited in Microsoft PowerPoint. These are native shapes, text, groups and attached connectors. [Executable Python example](../../../examples/process-52.py) / [R example](../../../examples/process-52.R).

Export also writes a `.diagram.json` companion containing the original native document. The full original document, exact metadata and typed identity-to-object mapping are embedded in `customXml/item1.xml`. This retains the original source; it does **not** import subsequent PowerPoint edits. Native connector routing and font metrics can differ from the browser. Native connectors retain endpoint references across nested groups; custom ports approximate native side sites. Edge labels are independent editable text boxes. Inline PNG/JPEG are editable picture objects, stretched to node bounds; other/remote images refuse. Office may remove the embedded XML on save; keep the automatically written companion. See the [export contract](../../../docs/POWERPOINT.md).

[Scoped 5.2 measurements](../../../docs/qualification/GRAPH-AUTHORING-5.2.md#performance) cover SVG export, layout and host updates. Historical measurements remain [source-specific](../../../docs/qualification/POWERPOINT-PERFORMANCE.md).

## Current limits

5.2 verification covers installed Python 3.12, Windows R 4.5.2, Chrome and Microsoft PowerPoint. Other platforms/browsers and full accessibility certification remain unqualified. Native values are finite JSON; browser serialization does not preserve the textual spelling of signed zero. Use exact supplied strings for those quantities. Group dimensions remain authored; Arrange can require resizing a container. Images accept inline raster data or explicit HTTPS URLs; PNG refuses external images. SVG font fallback/wrapping can differ from editor CSS. Undo history and selection are session state, while document properties and viewport persist. Fitting very spread-out annotations can make text small; zoom and pan rather than expecting every dense diagram to be readable at one scale. The phone inspector overlays the canvas until toggled closed. Orthogonal routing searches bounded candidate channels and can leave unresolved crossings; it does not optimize edge-edge crossings or guarantee containment within every authored group. PowerPoint retains native attached connectors rather than reproducing browser obstacle detours. Anchored arrangement preserves selected sibling records; it may require an explicit Fit containers afterward. Caption separation uses a bounded search and may leave collisions unresolved; it now keeps new placements within a valid common group. Reader mode is a presentation policy, not authentication. Hosts select reader mode through the public embedding contract; their adapter behavior is governed in their own repository. Multi-selection scalar editing is contextual; complete record replacement and metadata editing remain single-object operations. No independent human-usability certification or universal collision-free layout is claimed.

[Current verification and limitations](../../../docs/qualification/GRAPH-AUTHORING-5.2.md) | [Architecture and library comparison](../../../docs/ARCHITECTURE.md) | [Native model/security contract](../../../docs/CONTRACT.md)

## Development

`npm ci && npm run build` reproduces paired R/Python assets. Run `python -m unittest discover -s tests -v`, `Rscript tests/native.R` with the installed package and `DIAGRAMENGINE_EVIDENCE` set to an existing external output directory, and `node tests/model.mjs <architecture.json>`. Maintained Chrome drivers are in tests/browser_*.js; their fixture/output directory is external to source. Build/install identity and actual browser evidence are recorded with the qualification report.

This repository is private. See [LICENSE](../../../LICENSE); third-party software notices ship with both packages.
