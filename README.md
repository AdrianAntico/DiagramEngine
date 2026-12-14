[![Explore the cutaway V8. Select a piston to inspect its assembly.](docs/images/atlas/ls1.png)](https://adrianantico.github.io/DiagramEngine/ls1.html)

# DiagramEngine

**Draw in R or Python. Edit in your browser. Bring the changes back to code.**

[![License](https://img.shields.io/badge/license-Apache%202.0-blue)](LICENSE) [![Python](https://img.shields.io/badge/Python-3.10%2B-3776ab)](pyproject.toml) [![R](https://img.shields.io/badge/R-4.1%2B-276DC3)](DESCRIPTION)

[Live Atlas](https://adrianantico.github.io/DiagramEngine/gallery.html) · [Playground](https://adrianantico.github.io/DiagramEngine/playground.html) · [Documentation](https://adrianantico.github.io/DiagramEngine/) · [Quick start](#quick-start) · [Gallery](#gallery) · [API](docs/API.md) · [3D](docs/SCENE3D.md) · [Changelog](CHANGELOG.md)

## Quick start

Build a review workflow in **60 seconds**. Start in a writable folder. Choose one language. The two examples write the same filenames, so use separate folders to keep both copies.

**Python 3.10 or later**

```sh
python -m pip install diagramengine
```

**R**

```r
install.packages("remotes", repos = "https://cloud.r-project.org")
remotes::install_github("AdrianAntico/DiagramEngine")
```

The editor runs locally with bundled browser assets. For prepared tables, install `python -m pip install "diagramengine[tables]"` or `install.packages("data.table")`. Editable PowerPoint export requires `python -m pip install "diagramengine[slides]"`, including when called from R.

<details open>
<summary>Python: create two nodes, connect them, open the editor</summary>

```python
from diagramengine import Diagram, Node, Edge, Export

diagram = Diagram(
    nodes=[Node("source", "Draft"), Node("review", "Review")],
    edges=[Edge("handoff", "source", "review", "Submit")],
    title="A review process",
)
Export(diagram, "diagram.html")
Export(diagram, "reader.html", mode="reader")
```

Open `diagram.html` to author or `reader.html` to explore in a trusted browser. In a trusted notebook, `diagramengine.Render(diagram)` returns displayable HTML after `import diagramengine`.

</details>

<details open>
<summary>R: the equivalent native authoring workflow</summary>

```r
library(DiagramEngine)

diagram <- Diagram(
  nodes = list(
    Node("source", "Draft"),
    Node("review", "Review")
  ),
  edges = list(Edge("handoff", "source", "review", "Submit")),
  title = "A review process"
)
Export(diagram, "diagram.html")
Export(diagram, "reader.html", mode = "reader")
```

`Render(diagram)` returns htmltools HTML for a trusted host or viewer. Both presentations run without a Shiny server.

</details>

## Gallery

| [Inspect a production cell](examples/inspection-cell-motion.py) | [Follow a pump handover](examples/pump-transfer-motion.py) |
|---|---|
| ![Inspection cell](docs/images/atlas/inspection-cell.png) | ![Pump handover](docs/images/atlas/pump-transfer.png) |
| [Trace network redundancy](examples/fieldwork.py) | [Read an approval process](examples/professional-gallery.R) |
| ![Network](docs/images/atlas/backbone.png) | ![Approval workflow](docs/images/atlas/cross-functional-bpmn.png) |
| [Inspect a linkage](examples/scene3d-fourbar.py) | [Explore a cylinder](examples/scene3d-single.py) |
| ![Four-bar linkage](docs/images/atlas/fourbar.png) | ![Cylinder in section](docs/images/atlas/single.png) |

[All 25 examples with source and commands](docs/GALLERY.md) · [Explore the interactive Atlas](https://adrianantico.github.io/DiagramEngine/gallery.html)

## Why DiagramEngine?

- **Keep edits when you switch languages.** [Save and reopen a diagram](#from-an-edit-to-a-reusable-diagram) with stable identities and regenerate native constructors.
- **Give stakeholders a map they can explore.** The [offline reader](docs/READER-MODE.md) keeps navigation and selection available without editing controls.
- **Deliver shapes your audience can revise.** [Export editable slides](docs/SLIDES.md) with connectors attached to nodes.
- **Show what moves.** [Drive a mechanism](examples/rack-drive-motion.py) with a motion signal or [open a 3D cutaway](examples/scene3d-ls1.R).
- **Work across levels of detail.** [Group an architecture](examples/architecture-80.py) or [trace a typed connection](docs/API.md#port).

[![Nested architecture](docs/images/architecture-80-reader.png)](examples/architecture-80.py)

## From an edit to a reusable diagram

1. Open `diagram.html`, select **Review**, change its label to **Peer review**, then click **Apply properties**. Check that the node on the canvas has changed.
2. Save the edited diagram as JSON from the editor. Keep it alongside your code.
3. Open that JSON with `Open("reviewed.json")` in either language. Use `Export` to create a new reader or `Code` to generate constructors for the edited diagram.

[Reader mode](docs/READER-MODE.md) hides authoring controls. It does not restrict access to the data in the file.

## Editable PowerPoint

Install Node.js 18+ and run `python -m pip install "diagramengine[slides]"`. In R, set `DIAGRAMENGINE_PYTHON` to the full path of that environment’s Python executable.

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
