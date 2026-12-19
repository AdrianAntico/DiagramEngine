# DiagramEngine authoring handbook

## Publish systems at multiple levels

Use `ComposePublication()` in R or Python for navigable overviews, subsystem views, and exact relationship tracing. The same editable document publishes to PowerPoint, interactive HTML, vector PDF, and SVG. [Multi-scale workflow](MULTISCALE-PUBLICATION.md) | [Three measured publications](qualification/MULTISCALE-PUBLICATION.md)

Use Python `PublishSource()`, the `publish-source` CLI command, or `diagram_publish_source` over MCP to turn a local technical source into a measured, editable publication. Open its linked reader, revise the exact source diagram in Studio, and carry compatible edits forward when the source changes. [Source-to-publication workflow](SOURCE-HIERARCHY.md#publish-directly-from-a-local-source)

Choose **Briefing** for an opening view or **Relationship tracing** for fast access to exact editable connectors. Open prepared Kubernetes manifests in R, Python, or Studio to trace declared resource relationships and review changes across releases. [Publication objectives](SOURCE-HIERARCHY.md#select-a-quality-reviewed-publication) · [Kubernetes workflows](KUBERNETES-SOURCE.md)

## Reuse a visual design system

Apply a coordinated theme, typography, gradients, group styles and connector treatment to existing diagrams with `DesignParams()` and `Restyle()`. Protect explicit design exceptions by typed identity. The [bilingual design-system example](DESIGN-SYSTEMS.md) publishes the same editable graph in two visual systems.

## Advanced visual composition

Build editable holographic pipelines, neon infrastructure diagrams, radial technical interfaces, and isometric scenes. [Style presets, native export behavior, and runnable R and Python examples](VISUAL-COMPOSITION.md).

## Flowchart authoring

![Six editable flowchart stencils in the installed DiagramEngine author](images/flowchart-completion-author.png)

The same diagram is executable in [Python](../examples/flowchart-stencils.py) and [R](../examples/flowchart-stencils.R). It uses native flowchart shapes, declared ports, and an Ink theme. Use the palette to add shapes, or pass the shape name to NodeParams. Export the result as SVG or native editable PowerPoint.

<details>
<summary>See a lane before and after step removal</summary>

The editor removes the selected step, reconnects its typed neighbors and compacts the aligned lane in one edit. Off-lane branches remain attached. The after image also uses the explicit **Separate captions** action.

![Aligned review lane before step removal](images/lane-compaction-before.png)

![Review lane after step removal and caption separation](images/lane-compaction-after.png)

</details>

## Technical diagramming in 8.0

Use the **New shape** palette to add one of eight existing technical node kinds. Right-click a node or use **Shift+F10** on a focused node to reach its editing actions. Large R code exports use smaller explicit constructor statements, and native round trips retain numeric signed zero.

Use typed UML-class, UML-component, ERD-entity, service and bounded BPMN content with readable compartments. Explicit ELK layered layout arranges nested groups, ports, labels and cross-container edges in four directions. The browser runs the solver in a disposable worker, then applies one undoable revision; concurrent edits or reader transitions reject stale results. Manual geometry and Save/Open remain independent of layout.

Named `Port()` records now support literal `value_type` and `max_connections` constraints. Both languages, prepared tables, browser connection controls, and the existing MCP update operation share those native rules. They validate declared interfaces; they do not infer scientific compatibility or execute workflows.

Import declared Mermaid flowcharts, Graphviz DOT and single-page diagrams.net XML, including compressed pages. Export Mermaid, DOT and uncompressed diagrams.net XML. Hash-bound native companions preserve exact DiagramEngine structure; external parsing uses explicit supported subsets and rejects unsupported syntax. DOT import retains incompatible quoted IDs in source metadata and assigns stable editable native identities. Optional MCP stdio tools expose the same typed operations, with an explicit workspace and no second document registry. [Verified Bazel and Ninja examples](qualification/NATIVE-MOTION-AND-VISUAL-ENGINEERING.md#source-maintenance-and-visual-engineering)

[Technical APIs and limits](TECHNICAL-DIAGRAMMING.md) | [Installed verification](qualification/TECHNICAL-DIAGRAMMING-8.0.md) | [Existing alignment and routing assistance](GRAPH-AUTHORING.md)

### Find and focus without losing the full graph

The author and reader explorers search supplied labels, kinds and typed identities. Results show fifty items per page; exact properties expand only when requested. Activate a result to select it, bring it into view, and move keyboard focus to its canvas object. Use **Focus selection** or **F** to bring an existing selection back into view. These operations move the camera without rearranging authored nodes. All source nodes and edges remain in the canonical diagram, including offscreen content. When a connection spans a wide diagram, find it by name, then choose its **Source** or **Target** to inspect each node at a readable zoom. The result shows each endpoint's type and identity. Open **Declared connections** on a node result to follow its incoming, outgoing, bidirectional, or undirected links. Each link offers the connection and the adjacent node.

![Following a declared connection to its typed target at 390 pixels](qualification/maturity-6/declared-connections-phone.png)

[Keyboard-accessible node context actions](images/context-80-phone.png)

On a phone, the canvas starts clear. **Properties** opens or closes the inspector; the session drawer does not rewrite authored positions. Named-port dialogs show declared types and limits and explain refused connections. Native React Flow editing, explicit layout, undo/redo and readable code export remain the same operations.

<details><summary>Technical compartments, compound layout and exact interchange - runnable Python and R</summary>

Requires Node.js 18+ for host Arrange/import/export. The HTML editor is standalone.

```python
from diagramengine import (
    Diagram, Node, Edge, NodeContentParams, LayoutParams,
    Arrange, Export, Import,
)

diagram = Diagram(
    nodes=[
        Node("record", "Observation", NodeContentParams=NodeContentParams(
            kind="erd-entity", details="PK observation_id\nvalue: supplied binary64",
        )),
        Node("review", "Review", NodeContentParams=NodeContentParams(
            kind="service", details="Explicit supplied observations only",
        )),
    ],
    edges=[Edge("supplied", "record", "review", "review")],
    LayoutParams=LayoutParams(algorithm="elk-layered"),
)
diagram = Arrange(diagram)
Export(diagram, "technical.html")
Export(diagram, "technical.drawio")
assert Import("technical.drawio") == diagram
```

```r
library(DiagramEngine)

diagram <- Diagram(
  nodes = list(
    Node("record", "Observation", NodeContentParams = NodeContentParams(
      kind = "erd-entity", details = "PK observation_id\nvalue: supplied binary64"
    )),
    Node("review", "Review", NodeContentParams = NodeContentParams(
      kind = "service", details = "Explicit supplied observations only"
    ))
  ),
  edges = list(Edge("supplied", "record", "review", "review")),
  LayoutParams = LayoutParams(algorithm = "elk-layered")
)
diagram <- Arrange(diagram)
Export(diagram, "technical.html")
Export(diagram, "technical.drawio")
stopifnot(isTRUE(all.equal(Import("technical.drawio"), diagram, tolerance = 0)))
```

</details>

## Author and reader experiences

Use `Render(diagram, mode="reader")` for an interactive presentation without authoring tools, or `Export(diagram, "reader.html", mode="reader")` for standalone reading. R uses the same named parameter. Zoom, pan, Fit/Home, typed selection and accessible supplied-content inspection remain available; native editing is disabled. A trusted host switches the retained instance with `component.Mode("author")` / `component.Mode("reader")`. Reader exploration does not overwrite saved diagram data or the authored viewport. [Reader API and ReportIntelligence contract](READER-MODE.md).

### Advanced visual authoring

Select several objects, open **Edit selection**, and change only the checked fields. Mixed fills remain independent when you apply a shared border or typography. Invalid batches refuse atomically. Group siblings within a process lane without lifting them out of their container; ungroup nested selections while preserving world positions.

The contextual strip stays in place when selection changes, so the canvas no longer jumps between clicks. Reconnect native edge handles, edit labels directly, align, distribute, duplicate, reorder and undo through the same canonical document.

**Separate captions** explicitly adjusts conflicting caption offsets. It preserves nodes and relationships and reports unresolved collisions; manual geometry stays unchanged until you request an operation. [Authoring and verification](qualification/GRAPH-AUTHORING-5.2.md).

[Create and reuse custom vector stencils](VECTOR-STENCILS.md).

## Multi-page diagrams

Use `DiagramDocument(pages, title=...)` in R or Python to assemble existing diagrams into an ordered document. Each page keeps its own theme, viewport, and native diagram data. Export to HTML for the page navigator, or save the native JSON and reopen it later. [Create, edit, and print a document](DOCUMENTS.md).

## Professional gallery

Eight editable starters cover release decisions, BPMN lanes, systems architecture, ERD, UML, organizations, scientific relationships and strategy. [Browse the gallery and run the R or Python examples](PROFESSIONAL-GALLERY.md).

![Order fulfillment ERD in the installed print preview](images/professional-gallery/database-erd.png)

Use **Print / PDF** from the editor or reader to fit the full diagram to A4 or Letter. Use native PowerPoint export when recipients need editable shapes, labels and connectors.

## Current gallery

Actual installed 8.0 output from four self-contained bilingual programs. Relationships are illustrative supplied structure, not scientific findings. Each program exports editable JSON, reader and author HTML, native PowerPoint, Mermaid, DOT and draw.io.

| Example | Python | R |
|---|---|---|
| Nested system architecture | [Program](../examples/architecture-80.py) | [Program](../examples/architecture-80.R) |
| Process lanes and review loop | [Program](../examples/process-80.py) | [Program](../examples/process-80.R) |
| UML compartments and declared dependencies | [Program](../examples/hierarchy-80.py) | [Program](../examples/hierarchy-80.R) |
| Prepared observation schema and typed identities | [Program](../examples/scientific-80.py) | [Program](../examples/scientific-80.R) |

<details><summary>Complete architecture, process, UML and supplied scientific schema</summary>

![Full installed compound architecture](images/architecture-80-reader.png)
![Process lanes with bounded BPMN roles](images/process-80-reader.png)
![UML literal compartments and declared dependencies](images/hierarchy-80-reader.png)
![Prepared scientific schema without inferred relationships](images/scientific-80-reader.png)

</details>

<details><summary>Actual technical authoring and phone-width reader</summary>

![Typed compartments in the installed authoring canvas](images/technical-80-author.png)
![Process reader at 390px](images/process-80-phone.png)

Fit provides an overview; zoom, pan or Explore diagram content to read a dense graph. Phone fit does not promise that every label is readable simultaneously.

</details>

[Previous 5.2 gallery and evidence](history/5.2/README.md), [5.1](history/5.1/README.md), [5.0](history/5.0/README.md), [4.0](history/4.0/README.md) and [3.0](history/3.0/README.md) remain versioned.

## Start from a workflow template

In an empty editor, choose **Start from template** to preview one of fifteen editable workflows, including cross-team purchase approval and parallel budget and risk review, a causal-hypothesis diagram, data pipelines, organization charts, cloud zones, and experiments. Choose **Use template** to insert its editable nodes and connections. Cancel leaves the canvas unchanged. To reuse a connected section, select its nodes or group and use **Copy** and **Paste**. R, Python and MCP can save a copied section as a native diagram and paste it into another diagram. See [section reuse](API.md#copysection). Undo restores the empty diagram. See the [template gallery](TEMPLATES-11.md) for the named starters. The pipeline uses the new **Database** and **Document** stencils, which are also available in the shape palette.

Use **Find a shape** in the palette to filter by label or identifier. Drag a result onto the canvas, click it to add it, or press Enter when the search has one match. Escape clears the search.

![Prepared-data pipeline with editable database and document shapes](images/template-pipeline.png)

[Approval starter](images/template-approval.png) · [Grouped experiment](images/template-experiment.png) · [Phone reader](images/template-pipeline-phone.png) · [Qualification report](qualification/PROFESSIONAL-10.md)

<details>
<summary>Python · customize the pipeline and export editable PowerPoint</summary>

```python
from diagramengine import Export, Save, Template, ThemeParams

pipeline = Template("pipeline", title="Evidence pipeline", ThemeParams=ThemeParams(mode="ink"))
Save(pipeline, "evidence-pipeline.json")
Export(pipeline, "evidence-pipeline.pptx")
```

</details>

<details>
<summary>R · customize the pipeline and export editable PowerPoint</summary>

```r
library(DiagramEngine)

pipeline <- Template("pipeline", title = "Evidence pipeline", ThemeParams = ThemeParams(mode = "ink"))
Save(pipeline, "evidence-pipeline.json")
Export(pipeline, "evidence-pipeline.pptx")
```

</details>

## Visual editing

Start with `Diagram()` for a blank canvas. Use **Add node**, then edit its label, shape, dimensions, style or metadata in the inspector. The button and palette place the new shape in available space without moving existing shapes. Drag a palette shape onto the canvas when you want to choose its location. Draw connections between handles or use **Add connection** and choose its endpoints. Connections expose routing, direction, ports, arrowheads and appearance.

- Drag nodes and resize with native handles. Shift-click selects multiple objects.
- Group/ungroup and duplicate complete containers; use Align & layers for alignment, distribution and ordering. [Align](API.md#align) exposes the same bounded operation in R and Python. Nested sibling grouping retains its parent lane.
- Use Edit selection for partial-field batch changes; only checked fields change. Reload after another revision before applying.
- Separate captions is explicit and undoable. Select edges to limit its scope, or clear selection to process all captions.
- Arrange explicitly applies Dagre, grid or worker-backed ELK layered layout. Double-click a technical body/footer, or focus it and press Enter, to edit its literal content in one undoable transaction. Manual geometry persists until you request a layout change.
- Pan with right-drag, zoom or Fit, then save the authored viewport.
- Undo/redo restores structural and property edits. The Properties button keeps the inspector reachable when toolbar preferences change.
- The inspector scrolls independently. On narrow screens it overlays the canvas; toggle Properties to return to the full canvas.

### Insert or remove a step in a process

Select a directed connection and choose **Insert step**. With a connection focused, press **Shift+F10**, then choose **Insert step** from the context menu. DiagramEngine places a new node in available space, keeps the original connection?s caption and metadata on the upstream segment, and attaches the downstream segment to the original target. Undo reverses the entire edit.

![A review step inserted between existing nodes in the DiagramEngine editor](images/process-insert-after.png)

[Before the edit](images/process-insert-before.png) · [Phone-width editor](images/process-insert-phone.png)

<details>
<summary>Python · insert, save and export a review step</summary>

```python
from diagramengine import Diagram, Edge, Export, InsertStep, Node, NodeParams, RemoveStep, ReplaceShape, Save

flow = Diagram(
    [Node("receive", "Receive", NodeParams=NodeParams(x=40, y=80)),
     Node("publish", "Publish", NodeParams=NodeParams(x=250, y=80))],
    [Edge("process", "receive", "publish", "Prepared observations")],
)
reviewed = InsertStep(flow, "process", Node("review", "Review"), "after-review", make_room=True)
reviewed = ReplaceShape(reviewed, "review", "diamond")
Save(reviewed, "reviewed-flow.json")
Export(reviewed, "reviewed-flow.pptx")
Save(RemoveStep(reviewed, "review"), "reconnected-flow.json")
```

</details>

<details>
<summary>R · insert, save and export a review step</summary>

```r
library(DiagramEngine)

flow <- Diagram(
  list(Node("receive", "Receive", NodeParams = NodeParams(x = 40, y = 80)),
       Node("publish", "Publish", NodeParams = NodeParams(x = 250, y = 80))),
  list(Edge("process", "receive", "publish", "Prepared observations"))
)
reviewed <- InsertStep(flow, "process", Node("review", "Review"), "after-review", make_room = TRUE)
reviewed <- ReplaceShape(reviewed, "review", "diamond")
Save(reviewed, "reviewed-flow.json")
Export(reviewed, "reviewed-flow.pptx")
Save(RemoveStep(reviewed, "review"), "reconnected-flow.json")
```

</details>

For typed connections, supply matching step ports through `input_port` and `output_port`. Automatic insertion between groups uses the nearest shared container when the new step fits clear of existing shapes. Existing nodes stay in place.

For a crowded aligned sequence, select a connector and choose **Insert step and make room**. The editor moves the shortest downstream run needed to fit the new step, leaving the rest of the diagram in place. Off-lane branches remain fixed. An ambiguous aligned branch, obstacle or container boundary can prevent the move. Undo restores both the insertion and the moved shapes. In R or Python, opt in with `make_room` on `InsertStep()`.

Build standard flowcharts with [native stencils](API.md#flowchart-stencils) for start and end, data input/output, predefined processes, internal storage, preparation and off-page links.

Use **Components** to save selected shapes and their internal connections as a named file. Browse a local folder to filter by category, search, preview and insert a saved section. See [reusable sections](API.md#copysection).

Use **Apply size and make room** after editing width or height in Properties to move only newly obstructed siblings. The original node position and connector records stay in place. See [ResizeNode](API.md#resize-and-make-room).

Select a basic node and use **Change shape** beside **Edit label**. The node keeps its bounds, caption, ID, ports and attached connections. Use `ReplaceShape()` in R or Python, or `diagram_replace_shape` through MCP.

![A crowded process after DiagramEngine makes room for a step](images/process-room-after.png)

[Before insertion](images/process-room-before.png) · [Shape replacement](images/process-shape-replaced.png) · [Open the crowded process template](../examples/process-crowded.json) · [Qualification report](qualification/PROFESSIONAL-9.md)

To change the order of two adjacent interior steps, select a step and choose **Move step earlier** or **Move step later**. The two steps exchange positions and connections in one undoable edit. The operation refuses a branch, a port-type change, or a connector with authored captions, offsets, or metadata in the affected segment. R and Python expose `ReorderStep(document, node_id, direction)`.

To transfer a linear step, select it and choose **Move to another connection**. Select the destination connection and choose **Move step here**. The editor reconnects the original neighbors and inserts the step into the chosen connection in one Undo entry. A transfer can cross lanes when the source path and destination ports are compatible. To move several connected shapes without rewiring them, select sibling shapes, choose **Move section to group**, and select the destination group. **Move section here** keeps internal and external attachments.

<details>
<summary>Python · transfer a step across lanes</summary>

```python
from diagramengine import MoveStep, Save, Template

handoff = Template("handoff")
moved = MoveStep(handoff, "review", "flow-3")
Save(moved, "transferred-handoff.json")
```

</details>

<details>
<summary>R · transfer a step across lanes</summary>

```r
library(DiagramEngine)

handoff <- Template("handoff")
moved <- MoveStep(handoff, "review", "flow-3")
Save(moved, "transferred-handoff.json")
```

</details>

To remove a linear step, select it and choose **Remove step and reconnect**. Choose **Remove step and compact lane** from the context menu to close a clear aligned gap in the same edit. The same command is available through **Shift+F10**. Both outer ports stay attached and the upstream connection keeps its ID. DiagramEngine refuses branches, type changes, cross-container removals, and conflicting connector captions or metadata. Use explicit edits for those cases.

![A linear process after a step is removed and its neighboring nodes are reconnected](images/process-remove-after.png)

[Before removal](images/process-remove-before.png) · [Insertion across containers](images/process-cross-container.png)

Open the [linear process](../examples/process-review.json) or [grouped delivery](../examples/process-delivery.json) template from the editor. In R or Python, load a template with `Open(path)`. The [qualification report](qualification/PROFESSIONAL-8.md) shows the tested limits.

Both examples above use `RemoveStep(reviewed, "review")` to reconnect the original endpoints. MCP exposes `diagram_insert_step` and `diagram_remove_step`. Host edits require Node.js 18+. See [insertion](API.md#insertstep) and [removal](API.md#removestep) for the exact contracts.

![Current typed technical compartment editor](images/technical-80-author.png)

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

Configurations replace complete typed records. Label-only updates preserve geometry. R/Python Update returns a new native document; a mounted browser uses its component.Update method. The [contract](CONTRACT.md) explains these distinct host boundaries and full-array replacement semantics.

</details>

## Prepared tables and nested diagrams

`Diagram(nodes, edges)` accepts prepared **Polars** tables in Python and **data.table** in R. Node columns include id, label and NodeParams fields; edge columns include id, source, target, label and EdgeParams fields such as routing, source_port, target_port and waypoints. Extra columns become supplied metadata. An explicit metadata column must contain objects; conflicting keys refuse. Typed constructors expose full styling and ports. For mixed string and integer IDs in one column, use an Object series in Polars or a list column in data.table. Supply each edge waypoint list as ordered coordinate pairs, or construct that edge with Edge and EdgeParams.

Set a group node's `NodeParams(shape="group")`, then give children its ID through `NodeParams(parent=...)`. Child positions are relative to the container. IDs remain typed: numeric `1` and string `"1"` are different nodes. Use Rename to update references deliberately.

Flowcharts, architecture diagrams, dependency graphs, hierarchies, process maps, declared causal DAGs and general networks share this model. DiagramEngine validates structure; it does not infer causality, execute nodes or perform scientific analysis. Binary64 values, including signed zero, are preserved. Use metadata strings for quantities whose original decimal spelling or integer precision exceeds the native numeric range.

Runnable complete examples: [Python architecture](../examples/architecture.py), [R architecture](../examples/architecture.R). Both reconstruct the same native diagram.

## Public operations

| Purpose | Public operations |
|---|---|
| Author | Diagram, Node, Edge, Port |
| Configure | NodeContentParams, NodeParams, NodeStyleParams, EdgeParams, EdgeStyleParams, ImageParams, ThemeParams, LayoutParams, EditorParams, InteractionParams, ViewportParams |
| Inspect/edit | Inspect, Update, Rename, Arrange, ArrangeForFrame, Discover |
| Persist/interchange | Save, Open, Import, Code, Export |
| Display/embed | Render, Assets |

`Discover()` lists actual installed signatures. The [API reference](API.md), native R help and Python signatures expose explicit arguments and valid shape/routing choices. [AGENTS.md](../AGENTS.md) and the focused [diagram-authoring skill](../skills/diagram-authoring/SKILL.md) support agent workflows.

`Scene3D` is an interactive WebGL2 drill-down record, separate from native diagrams and from `ProjectScene`. See [scene3d](SCENE3D.md).

## Embedding and design

Load Assets once and embed multiple Render fragments with `assets=False` / `assets=FALSE`. Each mount has independent state, selection, history and a retained React Flow instance. The component exposes targeted revision-checked Update and change events. [See the full embedding contract](CONTRACT.md).

ThemeParams supports paper/ink plus explicit background, foreground, accent, muted, grid and font tokens. A report host can supply its existing design tokens directly. Per-object styles retain priority. There is no dependency on another ecosystem package or global theme registration.

## Exports

| Format | Result |
|---|---|
| JSON | Editable native diagram |
| R/Python | Readable public constructors reproducing the native document |
| HTML | Self-contained interactive editor |
| SVG | Static vector diagram through the browser export menu/API |
| PNG | Static raster through the browser export menu/API; inline images supported |
| PowerPoint | Native editable shapes, compartment text, groups and attached connectors |
| Mermaid / DOT / draw.io | Supported visible subsets plus an integrity-bound exact native companion |

SVG/PNG use the existing browser routing implementation. Host Export writes JSON, HTML, editable PowerPoint (`.pptx`), Mermaid/DOT/draw.io or readable code; it directs SVG/PNG requests to the browser. Keep JSON or code for DiagramEngine editing.

## Interactive analytical board

Use `Composition()` to place a live PlotEngine chart, TableEngine grid, or TextEngine note against a diagram node.
`SelectionBinding()` connects explicit keys across panels. Save the composition manifest and each owner's native model.

[Python board](../examples/analytical-board.py) | [R board](../examples/analytical-board.R) | [Composition API and export policies](ANALYTICAL-COMPOSITION.md) | [Publication and editable slides](ANALYTICAL-COMPOSITION.md#publication-and-editable-slides)

## Editable PowerPoint

Use the same installed API in R and Python: `Export(diagram, "diagram.pptx")`. R additionally needs the optional **zip** package (`install.packages("zip")`); Python uses its standard library. PowerPoint is not required to export.

![DiagramEngine scientific fixture rendered in Microsoft PowerPoint](images/powerpoint-80.png)

[Python presentation](examples/technical-80-python.pptx) / [R presentation](examples/technical-80-r.pptx), with [Python native companion](examples/technical-80-python.diagram.json) / [R companion](examples/technical-80-r.diagram.json). The linked bilingual examples export native objects. The separate Office qualification exercised editing and connector attachments across nine presentations. Compartments remain independent native text objects inside movable groups; connectors retain attachments.

Export also writes a `.diagram.json` companion containing the original native document. The full original document, exact metadata and typed identity-to-object mapping are embedded in `customXml/item1.xml`. This retains the original source; it does **not** import subsequent PowerPoint edits. Native connector routing and font metrics can differ from the browser. Native connectors retain endpoint references across nested groups; custom ports approximate native side sites. Edge labels are independent editable text boxes. Inline PNG/JPEG are editable picture objects, stretched to node bounds; other/remote images refuse. Office may remove the embedded XML on save; keep the automatically written companion. See the [export contract](POWERPOINT.md).

[DiagramEngine 8.0 browser and host measurements](qualification/TECHNICAL-DIAGRAMMING-8.0.md#measured-performance) separate model work, observed DOM application and collected JavaScript heap. Large R host updates and whole-result layout validation remain material costs.

[Scoped 6.0 measurements](qualification/TECHNICAL-DIAGRAMMING-6.0.md#performance) cover SVG export, layout and host updates. Historical measurements remain [source-specific](qualification/POWERPOINT-PERFORMANCE.md).
