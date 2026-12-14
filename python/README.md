# DiagramEngine

Build diagrams with Python, edit them in the browser and share an offline HTML reader. Save the editable graph as JSON and generate Python or R source from your edits.

![System architecture rendered by DiagramEngine](https://raw.githubusercontent.com/AdrianAntico/DiagramEngine/main/docs/images/architecture-80-reader.png)

## Install from a checkout

Use Python 3.10 or later. From the repository root, run

```sh
python -m pip install .
```

## Open your first diagram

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

Open `diagram.html` to move a node or change a label. Open `reader.html` to inspect the shared view. The browser assets are bundled.

For Polars input, install `python -m pip install ".[tables]"`. For editable PowerPoint export, use `python -m pip install ".[slides]"`. Host-side compound layout and format interchange require Node.js 18 or later.

[Examples](https://github.com/AdrianAntico/DiagramEngine/blob/main/docs/PROFESSIONAL-GALLERY.md) · [Source](https://github.com/AdrianAntico/DiagramEngine) · [Apache-2.0](https://github.com/AdrianAntico/DiagramEngine/blob/main/LICENSE)
