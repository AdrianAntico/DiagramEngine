"""Build an analytical board from four installed packages and their native archives."""
from argparse import ArgumentParser
from pathlib import Path

import diagramengine as de
import plotengine as pe
import polars as pl
import tableengine as ta
import textengine as te


STAGES = (
    ("ingest", "Ingest"),
    ("validate", "Validate"),
    ("publish", "Publish"),
)
PANELS = {
    "plot": ("plot-panel", "Records by stage"),
    "table": ("table-panel", "Supplied observations"),
    "notes": ("notes-panel", "Reading the board"),
}


def build_models():
    data = pl.DataFrame({
        "stage": [stage for stage, _ in STAGES],
        "records": [120, 104, 96],
        "score": [1.0000000000000002, -0.0, 0.8125],
    })
    workflow = [
        de.Node(stage, title, NodeParams=de.NodeParams(x=62 + index * 315, y=26, width=188, height=58))
        for index, (stage, title) in enumerate(STAGES)
    ]
    plot = de.Node("plot-panel", "", NodeParams=de.NodeParams(x=16, y=124, width=445, height=315))
    table = de.Node("table-panel", "", NodeParams=de.NodeParams(x=479, y=124, width=445, height=315))
    notes = de.Node("notes-panel", "", NodeParams=de.NodeParams(x=16, y=457, width=908, height=145))
    return {
        "diagram": de.Diagram(
            [*workflow, plot, table, notes],
            [de.Edge(f"to-{target}", source, target)
             for (source, _), (target, _) in zip(STAGES, STAGES[1:])],
            id="stage-board", title="Record pipeline",
            EditorParams=de.EditorParams(toolbar=False, inspector=False, minimap=False, palette=False, height=745),
        ),
        "plot": pe.Bars(
            data=data, x="stage", y="records", height=246, theme="studio",
            TitleParams=pe.TitleParams(show=False), ToolboxParams=pe.ToolboxParams(show=False),
            GridParams=pe.GridParams(top=26, bottom=52),
        ),
        "table": ta.Table(data, theme="studio", density="compact", InteractionParams=ta.InteractionParams(
            sorting=True, filtering=True, search=False, pagination=False,
            selection="single", editable=False,
        )),
        "notes": te.Text(te.Paragraph(
            "Select a stage to locate it in the diagram, chart, and table. "
            "The values are supplied examples. The record counts and scores describe distinct fields."
        ), title="Reading the board"),
    }


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--filter", action="store_true", help="Filter the table when a stage is selected")
    parser.add_argument("--reopen", action="store_true", help="Render the previously saved native models")
    args = parser.parse_args()
    target = args.directory.resolve()
    target.mkdir(parents=True, exist_ok=True)
    engines = {"diagram": de, "plot": pe, "table": ta, "notes": te}
    files = {kind: target / f"{kind}.json" for kind in engines}
    manifest = target / "composition.json"
    if args.reopen:
        composition = de.Open(manifest)
        models = {kind: engine.Open(files[kind]) for kind, engine in engines.items()}
    else:
        if any(path.exists() for path in files.values()):
            parser.error("Native archives already exist. Use --reopen or a new output directory.")
        models = build_models()
        for kind, engine in engines.items():
            engine.Save(models[kind], files[kind])
    if not args.reopen:
        composition = de.Composition(
            models["diagram"],
            [de.ComponentParams(id=kind, node=anchor, kind=kind if kind != "notes" else "text",
                                source=f"{kind}.html", title=title, height=185 if kind == "notes" else 315,
                                key_column="stage" if kind == "table" else None,
                                filter_on_selection=args.filter and kind == "table")
             for kind, (anchor, title) in PANELS.items()],
            [de.SelectionBinding(stage, stage) for stage, _ in STAGES],
            de.CompositionParams(min_width=945),
        )
        de.Save(composition, manifest)
    artifacts = [target / name for name in ("plot.html", "table.html", "notes.html")]
    if not artifacts[0].exists():
        pe.Export(models["plot"], artifacts[0])
    if not artifacts[1].exists():
        ta.Export(models["table"], artifacts[1])
    if not artifacts[2].exists():
        te.Export(models["notes"], artifacts[2])
    de.Export(composition, target / "index.html", mode="reader")


if __name__ == "__main__":
    main()
