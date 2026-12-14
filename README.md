# DiagramEngine

[![License](https://img.shields.io/badge/license-Apache%202.0-blue)](LICENSE) [![Python](https://img.shields.io/badge/Python-3.10%2B-3776ab)](pyproject.toml) [![R](https://img.shields.io/badge/R-DiagramEngine-276DC3)](DESCRIPTION)

Build a diagram in **R or Python**, move the shapes in your browser, and take the edits back to code. Share a self-contained HTML reader or deliver editable PowerPoint shapes and connectors.

[Quick start](#quick-start) · [Gallery](docs/PROFESSIONAL-GALLERY.md) · [API reference](docs/API.md) · [PowerPoint](docs/POWERPOINT.md) · [Limits](#current-limits)

[![Nested system architecture rendered by DiagramEngine](docs/images/architecture-80-reader.png)](examples/architecture-80.py)

## Quick start

From a checkout, run the commands for your language in the repository root.

**Python 3.10 or later**

```sh
python -m pip install .
```

**R**

```r
install.packages(c("jsonlite", "htmltools"), repos = "https://cloud.r-project.org")
install.packages(".", repos = NULL, type = "source")
```

The editor runs locally with bundled browser assets. For prepared tables, install `python -m pip install ".[tables]"` or `install.packages("data.table")`. Editable PowerPoint export requires `python -m pip install ".[slides]"`, including when called from R.

<details open>
<summary>Python: create two nodes, connect them, open the editor</summary>

```python
from diagramengine import Diagram, Node, Edge, Export, Render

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

## Diagram Studio for Windows

The standalone Windows application is in maintenance-only status. DiagramEngine’s R and Python packages remain in active development. [Frozen Studio build, installation and resumption](docs/architecture/DIAGRAM-STUDIO-FROZEN-STATE.md)

[Start in R or Python](#quick-start) · [Open Studio](studio/README.md) · [Reconstruct a reference](studio/README.md#reconstruct-from-a-reference) · [Editable PowerPoint](docs/POWERPOINT.md) · [API reference](docs/API.md) · [Verification and limits](studio/ACCEPTANCE.md)

On Windows, double-click **Start Diagram Studio.cmd** at the checkout root. Add a first shape, start from a template, or open a reference image from the blank canvas. An editable example is available under **File → New from sample**. [Windows setup](studio/README.md#start-from-a-windows-checkout) · [Hands-on evaluation](studio/EVALUATION.md)

## Work in Studio

Use **Edit motion** to animate native parts, or open **Motion** to inspect and play a saved timeline. The editable LS1 cutaway links eight pistons to four shared crankpins. Change RPM during playback, slow the same mechanism down to inspect it, or seek directly to a reference time. The installed examples also include a single cylinder and a measured four-bar linkage. [Native motion in R, Python, Studio, and HTML](docs/MOTION.md)

Track the eleven strategic capabilities, current evidence and next engineering priorities in the [capability roadmap](docs/roadmap/DIAGRAMENGINE-10-KILLER-CAPABILITIES.md).

Coding agents can turn declared dependencies, PDF navigation, and reviewed image evidence into editable diagrams. Inspect full-resolution renders, refine native labels and routes, and export the exact reviewed revision. [Agent visual review](docs/AGENT-VISUAL-REVIEW.md) · [Rendered examples and verification](docs/qualification/MASTER-AUTONOMOUS-VISUAL-CREATION.md)

Use **Diagram** to arrange and edit the diagram, **Code** to work with R or Python, and **Split** to see both. **Night mode** in the top bar darkens the editing interface and code without restyling the diagram. Studio saves the project, references, source, and visual edits together. Rebuilds replay compatible visual edits against the new source result. If the source and canvas change the same property differently, Studio reports the conflict.

Use **Review build** to inspect the current and proposed diagrams side by side before adopting a new source revision. Review competing field values, locate the affected shape or connector, and choose the source or compatible canvas value. Applying the proposal records one undoable project change. [Source review in Studio](studio/README.md)

Studio can publish grouped diagrams as an editable PowerPoint overview, group detail pages and an exact original appendix, accompanied by a native document and HTML reader. See [grouped publication](studio/README.md#publish-grouped-diagrams).

![Diagram Studio Split mode showing generated Python and the live approval workflow](docs/images/diagram-studio-split.png)

### Reconstruct a reference

Paste an image in Studio or drop one into **Image**, then choose **Convert image**. Studio shows an editable draft and checks local corrections against actual DiagramEngine renders. Use **Stop and edit draft** to keep the best result so far. Review the original image beside the draft, then choose **Use this diagram** to apply it as an undoable edit. [Reconstruction workflow and supported inputs](studio/README.md#reconstruct-from-a-reference)

![Supplied ChatGPT architecture image beside its editable native DiagramEngine reconstruction](docs/images/chatgpt-to-native-80.png)

The left image is the supplied visual target; the right is the real installed DiagramEngine authoring canvas in a controlled headless Chrome comparison. The maintained [Python reconstruction](examples/enterprise-ai-platform.py) produces [1,075 editable objects and 38 attached connections](examples/enterprise-ai-platform.json). An actual label edit and Undo were verified in this canvas. The reference's KPI values are illustrative. This is an **agent-assisted reconstruction**, not automatic image recognition or a one-click image converter.

<details>
<summary>Smaller reconstruction with installed R/Python rebuild verification</summary>

![Editable event-ingestion reconstruction in the DiagramEngine reader](docs/images/studio-reconstructed-architecture.png)

This controlled reconstruction uses native nodes, a group, and attached connectors. The diagram shown was edited and rebuilt from installed R and Python. See the [Studio reconstruction workflow](studio/README.md#reconstruct-from-a-reference) for the steps and the [acceptance matrix](studio/ACCEPTANCE.md) for the scope of verification.

</details>

### Embed the diagram editor

Use the [browser host contract](studio/HOST.md) to open, edit, validate, and save a native diagram inside another application. The host supplies artifact identity and storage. DiagramEngine's [library composition tools](docs/ANALYTICAL-COMPOSITION.md) remain available to report and application hosts. See the [Unified Studio migration record](studio/migration/README.md) for archived cross-engine authoring.

[Install or build Studio](studio/README.md#build-the-portable-folder) · [Technical diagramming and Visio import](docs/TECHNICAL-DIAGRAMMING.md#vsdx-import) · [Embedding contract](docs/CONTRACT.md#retained-editing) · [Installed regression suite](docs/TESTING.md) · [Engine limits](#current-limits) · [Engineering qualification](docs/qualification/MATURITY-6.md)

## Publish systems at multiple levels

Use `ComposePublication()` in R or Python for navigable overviews, subsystem views, and exact relationship tracing. The same editable document publishes to PowerPoint, interactive HTML, vector PDF, and SVG. [Multi-scale workflow](docs/MULTISCALE-PUBLICATION.md) | [Three measured publications](docs/qualification/MULTISCALE-PUBLICATION.md)

Use Python `PublishSource()`, the `publish-source` CLI command, or `diagram_publish_source` over MCP to turn a local technical source into a measured, editable publication. Open its linked reader, revise the exact source diagram in Studio, and carry compatible edits forward when the source changes. [Source-to-publication workflow](docs/SOURCE-HIERARCHY.md#publish-directly-from-a-local-source)

Choose **Briefing** for an opening view or **Relationship tracing** for fast access to exact editable connectors. Open prepared Kubernetes manifests in R, Python, or Studio to trace declared resource relationships and review changes across releases. [Publication objectives](docs/SOURCE-HIERARCHY.md#select-a-quality-reviewed-publication) · [Kubernetes workflows](docs/KUBERNETES-SOURCE.md)

## Reuse a visual design system

Apply a coordinated theme, typography, gradients, group styles and connector treatment to existing diagrams with `DesignParams()` and `Restyle()`. Protect explicit design exceptions by typed identity. The [bilingual design-system example](docs/DESIGN-SYSTEMS.md) publishes the same editable graph in two visual systems.

## Advanced visual composition

Build editable holographic pipelines, neon infrastructure diagrams, radial technical interfaces, and isometric scenes. [Style presets, native export behavior, and runnable R and Python examples](docs/VISUAL-COMPOSITION.md).

## Flowchart authoring

![Six editable flowchart stencils in the installed DiagramEngine author](docs/images/flowchart-completion-author.png)

The same diagram is executable in [Python](examples/flowchart-stencils.py) and [R](examples/flowchart-stencils.R). It uses native flowchart shapes, declared ports, and an Ink theme. Use the palette to add shapes, or pass the shape name to NodeParams. Export the result as SVG or native editable PowerPoint.

<details>
<summary>See a lane before and after step removal</summary>

The editor removes the selected step, reconnects its typed neighbors and compacts the aligned lane in one edit. Off-lane branches remain attached. The after image also uses the explicit **Separate captions** action.

![Aligned review lane before step removal](docs/images/lane-compaction-before.png)

![Review lane after step removal and caption separation](docs/images/lane-compaction-after.png)

</details>

## Technical diagramming in 8.0

Use the **New shape** palette to add one of eight existing technical node kinds. Right-click a node or use **Shift+F10** on a focused node to reach its editing actions. Large R code exports use smaller explicit constructor statements, and native round trips retain numeric signed zero.

Use typed UML-class, UML-component, ERD-entity, service and bounded BPMN content with readable compartments. Explicit ELK layered layout arranges nested groups, ports, labels and cross-container edges in four directions. The browser runs the solver in a disposable worker, then applies one undoable revision; concurrent edits or reader transitions reject stale results. Manual geometry and Save/Open remain independent of layout.

Named `Port()` records now support literal `value_type` and `max_connections` constraints. Both languages, prepared tables, browser connection controls, and the existing MCP update operation share those native rules. They validate declared interfaces; they do not infer scientific compatibility or execute workflows.

Import declared Mermaid flowcharts, Graphviz DOT and single-page diagrams.net XML, including compressed pages. Export Mermaid, DOT and uncompressed diagrams.net XML. Hash-bound native companions preserve exact DiagramEngine structure; external parsing uses explicit supported subsets and rejects unsupported syntax. DOT import retains incompatible quoted IDs in source metadata and assigns stable editable native identities. Optional MCP stdio tools expose the same typed operations, with an explicit workspace and no second document registry. [Verified Bazel and Ninja examples](docs/qualification/NATIVE-MOTION-AND-VISUAL-ENGINEERING.md#source-maintenance-and-visual-engineering)

[Technical APIs and limits](docs/TECHNICAL-DIAGRAMMING.md) | [Installed verification](docs/qualification/TECHNICAL-DIAGRAMMING-8.0.md) | [Existing alignment and routing assistance](docs/GRAPH-AUTHORING.md)

### Find and focus without losing the full graph

The author and reader explorers search supplied labels, kinds and typed identities. Results show fifty items per page; exact properties expand only when requested. Activate a result to select it, bring it into view, and move keyboard focus to its canvas object. Use **Focus selection** or **F** to bring an existing selection back into view. These operations move the camera without rearranging authored nodes. All source nodes and edges remain in the canonical diagram, including offscreen content. When a connection spans a wide diagram, find it by name, then choose its **Source** or **Target** to inspect each node at a readable zoom. The result shows each endpoint's type and identity. Open **Declared connections** on a node result to follow its incoming, outgoing, bidirectional, or undirected links. Each link offers the connection and the adjacent node.

![Following a declared connection to its typed target at 390 pixels](docs/qualification/maturity-6/declared-connections-phone.png)

[Keyboard-accessible node context actions](docs/images/context-80-phone.png)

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

Use `Render(diagram, mode="reader")` for an interactive presentation without authoring tools, or `Export(diagram, "reader.html", mode="reader")` for standalone reading. R uses the same named parameter. Zoom, pan, Fit/Home, typed selection and accessible supplied-content inspection remain available; native editing is disabled. A trusted host switches the retained instance with `component.Mode("author")` / `component.Mode("reader")`. Reader exploration does not overwrite saved diagram data or the authored viewport. [Reader API and ReportIntelligence contract](docs/READER-MODE.md).

### Advanced visual authoring

Select several objects, open **Edit selection**, and change only the checked fields. Mixed fills remain independent when you apply a shared border or typography. Invalid batches refuse atomically. Group siblings within a process lane without lifting them out of their container; ungroup nested selections while preserving world positions.

The contextual strip stays in place when selection changes, so the canvas no longer jumps between clicks. Reconnect native edge handles, edit labels directly, align, distribute, duplicate, reorder and undo through the same canonical document.

**Separate captions** explicitly adjusts conflicting caption offsets. It preserves nodes and relationships and reports unresolved collisions; manual geometry stays unchanged until you request an operation. [Authoring and verification](docs/qualification/GRAPH-AUTHORING-5.2.md).

[Create and reuse custom vector stencils](docs/VECTOR-STENCILS.md).

## Multi-page diagrams

Use `DiagramDocument(pages, title=...)` in R or Python to assemble existing diagrams into an ordered document. Each page keeps its own theme, viewport, and native diagram data. Export to HTML for the page navigator, or save the native JSON and reopen it later. [Create, edit, and print a document](docs/DOCUMENTS.md).

## Professional gallery

Eight editable starters cover release decisions, BPMN lanes, systems architecture, ERD, UML, organizations, scientific relationships and strategy. [Browse the gallery and run the R or Python examples](docs/PROFESSIONAL-GALLERY.md).

![Order fulfillment ERD in the installed print preview](docs/images/professional-gallery/database-erd.png)

Use **Print / PDF** from the editor or reader to fit the full diagram to A4 or Letter. Use native PowerPoint export when recipients need editable shapes, labels and connectors.

## Current gallery

Actual installed 8.0 output from four self-contained bilingual programs. Relationships are illustrative supplied structure, not scientific findings. Each program exports editable JSON, reader and author HTML, native PowerPoint, Mermaid, DOT and draw.io.

| Example | Python | R |
|---|---|---|
| Nested system architecture | [Program](examples/architecture-80.py) | [Program](examples/architecture-80.R) |
| Process lanes and review loop | [Program](examples/process-80.py) | [Program](examples/process-80.R) |
| UML compartments and declared dependencies | [Program](examples/hierarchy-80.py) | [Program](examples/hierarchy-80.R) |
| Prepared observation schema and typed identities | [Program](examples/scientific-80.py) | [Program](examples/scientific-80.R) |

<details><summary>Complete architecture, process, UML and supplied scientific schema</summary>

![Full installed compound architecture](docs/images/architecture-80-reader.png)
![Process lanes with bounded BPMN roles](docs/images/process-80-reader.png)
![UML literal compartments and declared dependencies](docs/images/hierarchy-80-reader.png)
![Prepared scientific schema without inferred relationships](docs/images/scientific-80-reader.png)

</details>

<details><summary>Actual technical authoring and phone-width reader</summary>

![Typed compartments in the installed authoring canvas](docs/images/technical-80-author.png)
![Process reader at 390px](docs/images/process-80-phone.png)

Fit provides an overview; zoom, pan or Explore diagram content to read a dense graph. Phone fit does not promise that every label is readable simultaneously.

</details>

[Previous 5.2 gallery and evidence](docs/history/5.2/README.md), [5.1](docs/history/5.1/README.md), [5.0](docs/history/5.0/README.md), [4.0](docs/history/4.0/README.md) and [3.0](docs/history/3.0/README.md) remain versioned.

## Start from a workflow template

In an empty editor, choose **Start from template** to preview one of fifteen editable workflows, including cross-team purchase approval and parallel budget and risk review, a causal-hypothesis diagram, data pipelines, organization charts, cloud zones, and experiments. Choose **Use template** to insert its editable nodes and connections. Cancel leaves the canvas unchanged. To reuse a connected section, select its nodes or group and use **Copy** and **Paste**. R, Python and MCP can save a copied section as a native diagram and paste it into another diagram. See [section reuse](docs/API.md#copysection). Undo restores the empty diagram. See the [template gallery](docs/TEMPLATES-11.md) for the named starters. The pipeline uses the new **Database** and **Document** stencils, which are also available in the shape palette.

Use **Find a shape** in the palette to filter by label or identifier. Drag a result onto the canvas, click it to add it, or press Enter when the search has one match. Escape clears the search.

![Prepared-data pipeline with editable database and document shapes](docs/images/template-pipeline.png)

[Approval starter](docs/images/template-approval.png) ? [Grouped experiment](docs/images/template-experiment.png) ? [Phone reader](docs/images/template-pipeline-phone.png) ? [Qualification report](docs/qualification/PROFESSIONAL-10.md)

<details>
<summary>Python ? customize the pipeline and export editable PowerPoint</summary>

```python
from diagramengine import Export, Save, Template, ThemeParams

pipeline = Template("pipeline", title="Evidence pipeline", ThemeParams=ThemeParams(mode="ink"))
Save(pipeline, "evidence-pipeline.json")
Export(pipeline, "evidence-pipeline.pptx")
```

</details>

<details>
<summary>R ? customize the pipeline and export editable PowerPoint</summary>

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
- Group/ungroup and duplicate complete containers; use Align & layers for alignment, distribution and ordering. [Align](docs/API.md#align) exposes the same bounded operation in R and Python. Nested sibling grouping retains its parent lane.
- Use Edit selection for partial-field batch changes; only checked fields change. Reload after another revision before applying.
- Separate captions is explicit and undoable. Select edges to limit its scope, or clear selection to process all captions.
- Arrange explicitly applies Dagre, grid or worker-backed ELK layered layout. Double-click a technical body/footer, or focus it and press Enter, to edit its literal content in one undoable transaction. Manual geometry persists until you request a layout change.
- Pan with right-drag, zoom or Fit, then save the authored viewport.
- Undo/redo restores structural and property edits. The Properties button keeps the inspector reachable when toolbar preferences change.
- The inspector scrolls independently. On narrow screens it overlays the canvas; toggle Properties to return to the full canvas.

### Insert or remove a step in a process

Select a directed connection and choose **Insert step**. With a connection focused, press **Shift+F10**, then choose **Insert step** from the context menu. DiagramEngine places a new node in available space, keeps the original connection?s caption and metadata on the upstream segment, and attaches the downstream segment to the original target. Undo reverses the entire edit.

![A review step inserted between existing nodes in the DiagramEngine editor](docs/images/process-insert-after.png)

[Before the edit](docs/images/process-insert-before.png) ? [Phone-width editor](docs/images/process-insert-phone.png)

<details>
<summary>Python ? insert, save and export a review step</summary>

```python
from diagramengine import Diagram, Edge, Export, InsertStep, Node, NodeParams, RemoveStep, ReplaceShape, Save

flow = Diagram(
    [Node("receive", "Receive", NodeParams(x=40, y=80)),
     Node("publish", "Publish", NodeParams(x=250, y=80))],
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
<summary>R ? insert, save and export a review step</summary>

```r
library(DiagramEngine)

flow <- Diagram(
  list(Node("receive", "Receive", NodeParams(x = 40, y = 80)),
       Node("publish", "Publish", NodeParams(x = 250, y = 80))),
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

Build standard flowcharts with [native stencils](docs/API.md#flowchart-stencils) for start and end, data input/output, predefined processes, internal storage, preparation and off-page links.

Use **Components** to save selected shapes and their internal connections as a named file. Browse a local folder to filter by category, search, preview and insert a saved section. See [reusable sections](docs/API.md#copysection).

Use **Apply size and make room** after editing width or height in Properties to move only newly obstructed siblings. The original node position and connector records stay in place. See [ResizeNode](docs/API.md#resize-and-make-room).

Select a basic node and use **Change shape** beside **Edit label**. The node keeps its bounds, caption, ID, ports and attached connections. Use `ReplaceShape()` in R or Python, or `diagram_replace_shape` through MCP.

![A crowded process after DiagramEngine makes room for a step](docs/images/process-room-after.png)

[Before insertion](docs/images/process-room-before.png) ? [Shape replacement](docs/images/process-shape-replaced.png) ? [Open the crowded process template](examples/process-crowded.json) ? [Qualification report](docs/qualification/PROFESSIONAL-9.md)

To change the order of two adjacent interior steps, select a step and choose **Move step earlier** or **Move step later**. The two steps exchange positions and connections in one undoable edit. The operation refuses a branch, a port-type change, or a connector with authored captions, offsets, or metadata in the affected segment. R and Python expose `ReorderStep(document, node_id, direction)`.

To transfer a linear step, select it and choose **Move to another connection**. Select the destination connection and choose **Move step here**. The editor reconnects the original neighbors and inserts the step into the chosen connection in one Undo entry. A transfer can cross lanes when the source path and destination ports are compatible. To move several connected shapes without rewiring them, select sibling shapes, choose **Move section to group**, and select the destination group. **Move section here** keeps internal and external attachments.

<details>
<summary>Python ? transfer a step across lanes</summary>

```python
from diagramengine import MoveStep, Save, Template

handoff = Template("handoff")
moved = MoveStep(handoff, "review", "flow-3")
Save(moved, "transferred-handoff.json")
```

</details>

<details>
<summary>R ? transfer a step across lanes</summary>

```r
library(DiagramEngine)

handoff <- Template("handoff")
moved <- MoveStep(handoff, "review", "flow-3")
Save(moved, "transferred-handoff.json")
```

</details>

To remove a linear step, select it and choose **Remove step and reconnect**. Choose **Remove step and compact lane** from the context menu to close a clear aligned gap in the same edit. The same command is available through **Shift+F10**. Both outer ports stay attached and the upstream connection keeps its ID. DiagramEngine refuses branches, type changes, cross-container removals, and conflicting connector captions or metadata. Use explicit edits for those cases.

![A linear process after a step is removed and its neighboring nodes are reconnected](docs/images/process-remove-after.png)

[Before removal](docs/images/process-remove-before.png) ? [Insertion across containers](docs/images/process-cross-container.png)

Open the [linear process](examples/process-review.json) or [grouped delivery](examples/process-delivery.json) template from the editor. In R or Python, load a template with `Open(path)`. The [qualification report](docs/qualification/PROFESSIONAL-8.md) shows the tested limits.

Both examples above use `RemoveStep(reviewed, "review")` to reconnect the original endpoints. MCP exposes `diagram_insert_step` and `diagram_remove_step`. Host edits require Node.js 18+. See [insertion](docs/API.md#insertstep) and [removal](docs/API.md#removestep) for the exact contracts.

![Current typed technical compartment editor](docs/images/technical-80-author.png)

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

Configurations replace complete typed records. Label-only updates preserve geometry. R/Python Update returns a new native document; a mounted browser uses its component.Update method. The [contract](docs/CONTRACT.md) explains these distinct host boundaries and full-array replacement semantics.

</details>

## Prepared tables and nested diagrams

`Diagram(nodes, edges)` accepts prepared **Polars** tables in Python and **data.table** in R. Node columns include id, label and NodeParams fields; edge columns include id, source, target, label and EdgeParams fields such as routing, source_port, target_port and waypoints. Extra columns become supplied metadata. An explicit metadata column must contain objects; conflicting keys refuse. Typed constructors expose full styling and ports. For mixed string and integer IDs in one column, use an Object series in Polars or a list column in data.table. Supply each edge waypoint list as ordered coordinate pairs, or construct that edge with Edge and EdgeParams.

Set a group node's `NodeParams(shape="group")`, then give children its ID through `NodeParams(parent=...)`. Child positions are relative to the container. IDs remain typed: numeric `1` and string `"1"` are different nodes. Use Rename to update references deliberately.

Flowcharts, architecture diagrams, dependency graphs, hierarchies, process maps, declared causal DAGs and general networks share this model. DiagramEngine validates structure; it does not infer causality, execute nodes or perform scientific analysis. Binary64 values, including signed zero, are preserved. Use metadata strings for quantities whose original decimal spelling or integer precision exceeds the native numeric range.

Runnable complete examples: [Python architecture](examples/architecture.py), [R architecture](examples/architecture.R). Both reconstruct the same native diagram.

## Public operations

| Purpose | Public operations |
|---|---|
| Author | Diagram, Node, Edge, Port |
| Configure | NodeContentParams, NodeParams, NodeStyleParams, EdgeParams, EdgeStyleParams, ImageParams, ThemeParams, LayoutParams, EditorParams, InteractionParams, ViewportParams |
| Inspect/edit | Inspect, Update, Rename, Arrange, ArrangeForFrame, Discover |
| Persist/interchange | Save, Open, Import, Code, Export |
| Display/embed | Render, Assets |

`Discover()` lists actual installed signatures. The [API reference](docs/API.md), native R help and Python signatures expose explicit arguments and valid shape/routing choices. [AGENTS.md](AGENTS.md) and the focused [diagram-authoring skill](skills/diagram-authoring/SKILL.md) support agent workflows.

`Scene3D` is an interactive WebGL2 drill-down record, separate from native diagrams and from `ProjectScene`. See [scene3d](docs/SCENE3D.md).

## Embedding and design

Load Assets once and embed multiple Render fragments with `assets=False` / `assets=FALSE`. Each mount has independent state, selection, history and a retained React Flow instance. The component exposes targeted revision-checked Update and change events. [See the full embedding contract](docs/CONTRACT.md).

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

[Python board](examples/analytical-board.py) | [R board](examples/analytical-board.R) | [Composition API and export policies](docs/ANALYTICAL-COMPOSITION.md) | [Publication and editable slides](docs/ANALYTICAL-COMPOSITION.md#publication-and-editable-slides)

## Editable PowerPoint

Use the same installed API in R and Python: `Export(diagram, "diagram.pptx")`. R additionally needs the optional **zip** package (`install.packages("zip")`); Python uses its standard library. PowerPoint is not required to export.

![DiagramEngine scientific fixture rendered in Microsoft PowerPoint](docs/images/powerpoint-80.png)

[Python presentation](docs/examples/technical-80-python.pptx) / [R presentation](docs/examples/technical-80-r.pptx), with [Python native companion](docs/examples/technical-80-python.diagram.json) / [R companion](docs/examples/technical-80-r.diagram.json). The linked bilingual examples export native objects. The separate Office qualification exercised editing and connector attachments across nine presentations. Compartments remain independent native text objects inside movable groups; connectors retain attachments.

Export also writes a `.diagram.json` companion containing the original native document. The full original document, exact metadata and typed identity-to-object mapping are embedded in `customXml/item1.xml`. This retains the original source; it does **not** import subsequent PowerPoint edits. Native connector routing and font metrics can differ from the browser. Native connectors retain endpoint references across nested groups; custom ports approximate native side sites. Edge labels are independent editable text boxes. Inline PNG/JPEG are editable picture objects, stretched to node bounds; other/remote images refuse. Office may remove the embedded XML on save; keep the automatically written companion. See the [export contract](docs/POWERPOINT.md).

[DiagramEngine 8.0 browser and host measurements](docs/qualification/TECHNICAL-DIAGRAMMING-8.0.md#measured-performance) separate model work, observed DOM application and collected JavaScript heap. Large R host updates and whole-result layout validation remain material costs.

[Scoped 6.0 measurements](docs/qualification/TECHNICAL-DIAGRAMMING-6.0.md#performance) cover SVG export, layout and host updates. Historical measurements remain [source-specific](docs/qualification/POWERPOINT-PERFORMANCE.md).

## Current limits

8.0 verification covers installed Python 3.12, Windows R 4.5.2, Chrome and Microsoft PowerPoint. Other platforms/browsers and full accessibility certification remain unqualified. Native values are finite JSON. DiagramEngine preserves numeric signed zero in its tested native serialization and code paths. Use strings for quantities that must retain their exact decimal spelling or exceed binary64 precision. Explicit geometry remains authored; compound Arrange with fit_groups can resize requested groups, while insufficient fixed group bounds refuse. Save/Open never rearranges diagrams. Images accept inline raster data or explicit HTTPS URLs; PNG refuses external images. SVG font fallback/wrapping can differ from editor CSS. Undo history and selection are session state, while document properties and viewport persist. Fitting very spread-out annotations can make text small; zoom and pan rather than expecting every dense diagram to be readable at one scale. The phone inspector is a session drawer opened with Properties; it overlays the canvas while requested. Large diagrams still require zoom, pan or focused selection for readable detail. Orthogonal routing searches bounded candidate channels and can leave unresolved crossings; it does not optimize edge-edge crossings or guarantee containment within every authored group. PowerPoint retains native attached connectors rather than reproducing browser obstacle detours. Anchored arrangement preserves selected sibling records; it may require an explicit Fit containers afterward. Caption separation uses a bounded search and may leave collisions unresolved; it now keeps new placements within a valid common group. Reader mode is a presentation policy, not authentication. Hosts select reader mode through the public embedding contract; their adapter behavior is governed in their own repository. Multi-selection scalar editing is contextual; complete record replacement and metadata editing remain single-object operations. No independent human-usability certification or universal collision-free layout is claimed.

[Current verification and limitations](docs/qualification/TECHNICAL-DIAGRAMMING-8.0.md) | [Architecture and library comparison](docs/ARCHITECTURE.md) | [Native model/security contract](docs/CONTRACT.md)

## Development

Host compound layout/interchange needs Node.js 18+. Browser compound layout needs Web Crypto and CSP permission for blob workers. Mermaid/DOT/draw.io support bounded subsets, not every foreign shape or style. BPMN/UML/ERD roles are literal technical content with bounded validation, not standards conformance or execution. [Exact scope](docs/TECHNICAL-DIAGRAMMING.md). The [BPMN guide](docs/BPMN.md) describes structural validation and editable BPMN 2.0 exchange.

`npm ci && npm run build` reproduces paired R/Python assets. Run `python -m unittest discover -s tests -v`, `Rscript tests/native.R` with the installed package and `DIAGRAMENGINE_EVIDENCE` set to an existing external output directory, and `node tests/model.mjs <architecture.json>`. Maintained Chrome drivers are in tests/browser_*.js; their fixture/output directory is external to source. Build/install identity and actual browser evidence are recorded with the qualification report.

## License

DiagramEngine’s original code is licensed under [Apache-2.0](LICENSE). See [NOTICE](NOTICE) and [bundled component licenses](inst/assets/THIRD-PARTY-NOTICES.txt). Third-party assets retain their own terms.
