# DiagramEngine

[![License](https://img.shields.io/badge/license-Apache%202.0-blue)](LICENSE) [![Python](https://img.shields.io/badge/Python-3.10%2B-3776ab)](pyproject.toml) [![R](https://img.shields.io/badge/R-DiagramEngine-276DC3)](DESCRIPTION)

Build a diagram in **R or Python**, move the shapes in your browser, and take the edits back to code. Share a self-contained HTML reader or deliver editable PowerPoint shapes and connectors.

[Quick start](#quick-start) · [Gallery](docs/PROFESSIONAL-GALLERY.md) · [API reference](docs/API.md) · [PowerPoint](#editable-powerpoint) · [Limits](#current-limits)

[![Nested system architecture rendered by DiagramEngine](docs/images/architecture-80-reader.png)](examples/architecture-80.py)

## What you can build

| [Approval workflow](examples/professional-gallery.py) | [Order data model](examples/professional-gallery.R) |
|---|---|
| ![A purchase moves between departments](docs/images/professional-gallery/cross-functional-bpmn.png) | ![Orders, lines and products with their keys](docs/images/professional-gallery/database-erd.png) |

Start with one of the [eight editable examples](docs/PROFESSIONAL-GALLERY.md). Follow an order across departments or follow the keys between tables. Each example gives you the diagram source, an editor, a reader and a PowerPoint deck.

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

## From an edit to a reusable diagram

1. Open `diagram.html`, select **Review**, and change its label.
2. Save the edited diagram as JSON from the editor. Keep it alongside your code.
3. Open that JSON with `Open("reviewed.json")` in either language. Use `Export` to create a new reader or `Code` to generate constructors for the edited diagram.

[Reader mode](docs/READER-MODE.md) hides authoring controls. It does not restrict access to the data in the file.

## Editable PowerPoint

With Node.js 18 or later and the Python `slides` extra installed, start from an editable template.

```python
from diagramengine import Export, Save, Template, ThemeParams

pipeline = Template("pipeline", title="Evidence pipeline", ThemeParams=ThemeParams(mode="ink"))
Save(pipeline, "pipeline.json")
Export(pipeline, "pipeline.pptx")
```

```r
library(DiagramEngine)

pipeline <- Template("pipeline", title = "Evidence pipeline", ThemeParams = ThemeParams(mode = "ink"))
Save(pipeline, "pipeline.json")
Export(pipeline, "pipeline.pptx")
```

![A pipeline with editable database and document shapes](docs/images/template-pipeline.png)

## Explore a working assembly

[![V8 cutaway built from parametric parts](docs/images/ls1-v8-native-cutaway.png)](docs/SCENE3D.md)

Rotate the assembly, separate its parts and inspect a section in the offline viewer. The [Python](examples/scene3d-ls1.py) and [R](examples/scene3d-ls1.R) programs build the same scene. With Node.js installed, run this from the checkout.

```sh
python examples/scene3d-ls1.py engine.scene3d.json --compile
# Or use R
Rscript examples/scene3d-ls1.R engine.scene3d.json --compile
```

Open `engine.html` to explore. Keep `engine.scene3d.json` for editing. [Scene3D guide](docs/SCENE3D.md)

## Choose the right operation

| If you need to… | Start here |
|---|---|
| Change a label or replace a shape | [Update](docs/API.md#update) |
| Make a connection accept only compatible data | [Port](docs/API.md#port) with `value_type` and `max_connections` |
| Add fields or operations to a class | [NodeContentParams](docs/API.md#nodecontentparams) |
| Reorganize a large workflow | [Arrange](docs/API.md#arrange) |
| Import an existing diagram | [Import](docs/API.md#import) |

## Current limits

- DiagramEngine 8.0 represents supplied relationships. A diagram alone does not establish causation or execute a business process.
- Keep large identifiers and exact decimal spellings as strings. Numeric values use binary64 precision.
- Dense labels may need manual adjustment. Check font substitution in the destination application before presenting.
- Include images inline for fully offline delivery. Remote image URLs still require access to their host.
- The optional desktop application is separate from these packages. Both quick starts use the bundled browser editor.

[Contribute](CONTRIBUTING.md) · [Report a security issue](SECURITY.md)

## License

DiagramEngine’s original code is licensed under [Apache-2.0](LICENSE). See [NOTICE](NOTICE) and [bundled component licenses](inst/assets/THIRD-PARTY-NOTICES.txt). Third-party assets retain their own terms.
