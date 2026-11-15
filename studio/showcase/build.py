"""Build the editable Grid Operations project from installed owner engines."""

from argparse import ArgumentParser
from base64 import b64decode, b64encode
from hashlib import sha256
from pathlib import Path
from textwrap import dedent
import json
import shutil
import subprocess
import tempfile

import diagramengine as de


PROJECT = "Northline Grid Operations"
ZONES = ("North", "Harbor", "Central", "Ridge", "Valley")
ZONE_DATA = """zones = ["North", "Harbor", "Central", "Ridge", "Valley"]
peak = [432, 390, 512, 301, 348]
capacity = [505, 438, 590, 376, 405]
reserve = [round((upper - load) / load, 4) for load, upper in zip(peak, capacity)]
cost = [63.2, 77.4, 59.3, 52.6, 69.1]
"""

TREND = """
import math
import polars as pl
import plotengine as pe

hour = [f"{i:02d}:00" for i in range(24)]
shape = [0.65, 0.62, 0.60, 0.59, 0.60, 0.64, 0.71, 0.77, 0.79, 0.78, 0.77, 0.79,
         0.82, 0.85, 0.89, 0.94, 0.97, 1.00, 0.98, 0.94, 0.88, 0.82, 0.76, 0.70]
load = [round(1983 * share, 1) for share in shape]
capacity = [round(2268 + 46 * math.cos(i * math.pi / 12), 1) for i in range(24)]
frame = pl.DataFrame({"Hour": hour, "Demand": load, "Available capacity": capacity})
component = pe.Lines(
    data=frame,
    x="Hour",
    y=["Demand", "Available capacity"],
    width="100%",
    height=251,
    theme="nocturne",
    AxisParams=pe.AxisParams(axis="y", name="MW", nameGap=43),
    EndLabelParams=pe.EndLabelParams(show=False),
    TitleParams=pe.TitleParams(show=False),
    LegendParams=pe.LegendParams(show=True, top=8),
    GridParams=pe.GridParams(top=47, bottom=45, left=73, right=25),
    ToolboxParams=pe.ToolboxParams(show=False),
)
"""

R_CAPACITY = """
d <- data.table::data.table(
  Zone = c("North", "Harbor", "Central", "Ridge", "Valley"),
  Demand = c(432, 390, 512, 301, 348),
  Capacity = c(505, 438, 590, 376, 405)
)
component <- PlotEngine::Bars(
  data = d,
  x = "Zone",
  y = c("Demand", "Capacity"),
  width = "100%",
  height = 252,
  theme = "nocturne",
  AxisParams = PlotEngine::AxisParams(axis = "y", name = "MW", nameGap = 37),
  TitleParams = PlotEngine::TitleParams(show = FALSE),
  LegendParams = PlotEngine::LegendParams(show = TRUE, top = 8),
  GridParams = PlotEngine::GridParams(top = 48, bottom = 46, left = 54, right = 20),
  ToolboxParams = PlotEngine::ToolboxParams(show = FALSE)
)
"""

def zone_plot(field, values, height):
    return f"""
import polars as pl
import plotengine as pe
{ZONE_DATA}
frame = pl.DataFrame({{"Zone": zones, "{field}": {values}}})
component = pe.Bars(
    data=frame,
    x="Zone",
    y="{field}",
    width="100%",
    height={height},
    theme="nocturne",
    AxisParams=pe.AxisParams(axis="y", name=""),
    TitleParams=pe.TitleParams(show=False),
    GridParams=pe.GridParams(top=20, bottom=42, left=55, right=22),
    ToolboxParams=pe.ToolboxParams(show=False),
)
"""


TABLE = f"""
import polars as pl
import tableengine as ta

{ZONE_DATA}
data = pl.DataFrame({{"Zone": zones, "Peak MW": peak, "Available MW": capacity,
                     "Reserve": reserve, "Cost USD/MWh": cost}})
component = ta.Table(
    data,
    theme="nocturne",
    density="compact",
    ColumnStyleParams=ta.ColumnStyleParams(
        column=["Zone", "Peak MW", "Available MW", "Reserve", "Cost USD/MWh"],
        width=[113, 108, 130, 101, 135],
        digits={{"Peak MW": 0, "Available MW": 0, "Reserve": 1, "Cost USD/MWh": 1}},
        percent={{"Reserve": True}},
    ),
    HeaderPathParams=ta.HeaderPathParams(
        column=["Peak MW", "Available MW", "Reserve", "Cost USD/MWh"],
        level=[["Capacity"], ["Capacity"], ["Dispatch"], ["Dispatch"]],
    ),
    InteractionParams=ta.InteractionParams(
        sorting=True, filtering=False, search=False, pagination=False, selection="single", editable=False
    ),
)
"""

SUMMARY = """
import textengine as te
component = te.Text(
    te.Heading("Northline grid · Summer operations", level=1, id="overview", StyleParams=te.StyleParams(font_size=32)),
    te.Paragraph("14 July 2025 · Peak demand 1,983 MW across five operating zones. Harbor had the narrowest available reserve.", id="summary"),
    title="System brief",
    ThemeParams=te.ThemeParams(mode="ink", accent="#63d5d1"),
    TypographyParams=te.TypographyParams(font_family="system-ui", font_size=15, min_font_size=14,
                                        max_width=1164, line_height=1.42),
)
"""

METHODS = r"""
import textengine as te
component = te.Text(
    te.Heading("How to read reserve margin", level=2, id="method"),
    te.Paragraph([
        te.Span("Available reserve", bold=True),
        te.Span(" compares supplied capacity with peak demand. "),
        te.Span("Dispatch cost", italic=True),
        te.Span(" is a separate scenario input, expressed in USD per megawatt-hour."),
    ], id="interpretation"),
    te.Equation(r"\mathrm{reserve\ margin}=\frac{C_{\mathrm{available}}-D_{\mathrm{peak}}}{D_{\mathrm{peak}}}", id="reserve"),
    te.Paragraph("Illustrative planning data. The values do not represent observed utility performance.", id="scope"),
    title="Review notes",
    ThemeParams=te.ThemeParams(mode="ink", accent="#63d5d1"),
    TypographyParams=te.TypographyParams(font_family="system-ui", font_size=15, min_font_size=14,
                                        max_width=620, line_height=1.48),
)
"""

PERFORMANCE = [
    ("system-brief", "text", "Operations brief", "py", SUMMARY, (24, 20, 1206, 142)),
    ("demand", "plot", "Hourly system load   ·   MW", "py", TREND, (24, 174, 732, 316)),
    ("capacity", "plot", "Peak and available capacity   ·   MW", "R", R_CAPACITY, (768, 174, 462, 316)),
    ("system-table", "table", "Zone dispatch ledger", "py", TABLE, (24, 502, 732, 295)),
    ("cost", "plot", "Dispatch cost   ·   USD/MWh", "py", zone_plot("Dispatch cost", "cost", 239), (768, 502, 462, 295)),
]

DISPATCH = [
    ("available", "plot", "Available capacity   ·   MW", "py", zone_plot("Available MW", "capacity", 247), (24, 102, 600, 304)),
    ("margin", "plot", "Reserve margin   ·   %", "py", zone_plot("Reserve margin (%)", "[round(100*x, 2) for x in reserve]", 247), (636, 102, 594, 304)),
    ("dispatch-table", "table", "Compare zone observations", "py", TABLE, (24, 418, 680, 300)),
    ("method", "text", "Reserve methodology", "py", METHODS, (716, 418, 514, 300)),
]


def save_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2) + "\n", encoding="utf8")


def process_diagram():
    steps = (("plan", "Forecast load", "Demand scenario"), ("limits", "Check capacity", "Available generation"),
             ("dispatch", "Assign dispatch", "Zone capacity and cost"), ("review", "Review reserves", "Escalation and sign-off"))
    nodes = [
        de.Node(key, title + "\n" + caption, de.NodeParams(x=68 + 278 * index, y=175, width=224, height=104),
                NodeStyleParams=de.NodeStyleParams(fill="#172d42", border_color="#5393ab", color="#eaf4f8"))
        for index, (key, title, caption) in enumerate(steps)
    ]
    edges = [de.Edge(f"to-{target[0]}", source[0], target[0]) for source, target in zip(steps, steps[1:])]
    return de.Diagram(nodes, edges, title="Summer dispatch review", id="northline-workflow",
                      ThemeParams=de.ThemeParams(mode="ink", accent="#62d4cf"),
                      metadata={"classification": "synthetic training data",
                                "precision_witness": [-0.0, 1.0000000000000002]})


def package_page(publication, panels, title, linked):
    with tempfile.TemporaryDirectory(prefix="northline-publication-") as directory:
        root = Path(directory)
        manifest = publication["manifest"]
        retained = []
        for entry, content in zip(manifest["artifacts"], publication["assets"], strict=True):
            if entry["path"] == manifest["entry"]:
                continue
            data = b64decode(content, validate=True)
            if sha256(data).hexdigest() != entry["sha256"]:
                raise ValueError("An owner artifact did not match its published hash")
            path = root / ("prior-composition.json" if entry["path"] == manifest["native"] else entry["path"])
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
            if entry["path"] != manifest["native"]:
                retained.append(entry["path"])
        original = de.Open(root / "prior-composition.json")
        records = []
        anchors = []
        for item, (_, _, _, _, _, box) in zip(original["components"], panels, strict=True):
            x, y, width, height = box
            anchors.append(de.Node(item["node"], "", de.NodeParams(x=x, y=y, width=width, height=height)))
            records.append(de.ComponentParams(
                item["id"], item["node"], item["kind"], item["source"], item["title"], height=height,
                key_column="Zone" if linked and item["kind"] == "table" else None,
            ))
        if linked:
            anchors.extend(
                de.Node("zone-" + zone.lower(), zone, de.NodeParams(x=24 + i * 244, y=24, width=228, height=55),
                        NodeStyleParams=de.NodeStyleParams(fill="#18354a", border_color="#4998a5", color="#eaf8fb"))
                for i, zone in enumerate(ZONES)
            )
        bindings = [de.SelectionBinding(zone, "zone-" + zone.lower()) for zone in ZONES] if linked else []
        shell = de.Diagram(anchors, title=title, id=original["diagram"]["id"],
                           ThemeParams=de.ThemeParams(mode="ink", background="#101c29", grid_color="#25394b", accent="#62d4cf"),
                           EditorParams=de.EditorParams(toolbar=False, inspector=False, minimap=False, palette=False,
                                                        height=max(box[-3] + box[-1] for *_, box in panels) + 160))
        composition = de.Composition(shell, records, bindings, CompositionParams=de.CompositionParams(min_width=1280))
        result = de.PreparePublication(composition, root, files=retained, evidence={
            item["id"]: item["evidence_ids"] for item in manifest["components"]
        })
        return {"manifest": result, "assets": [b64encode((root / file["path"]).read_bytes()).decode("ascii")
                                               for file in result["artifacts"]]}


def finalize(root):
    inputs = root / "sources"
    file = root / "studio.json"
    project = json.loads(file.read_text(encoding="utf8"))
    project.pop("boardJournal", None)
    project["base"] = process_diagram()
    project["context"] = "Synthetic operations planning example. All observations and workflow relationships are supplied by the showcase."
    diagram_source = inputs / "workflow.py"
    diagram_source.write_text(de.Code(project["base"], language="python"), encoding="utf8")
    (inputs / "workflow.R").write_text(de.Code(project["base"], language="r"), encoding="utf8")
    project["source"] = diagram_source.read_text(encoding="utf8")
    for page, panels, title, linked in zip(project["boardPages"], [PERFORMANCE, DISPATCH],
                                           ["System performance", "Zone dispatch"], [False, True], strict=True):
        page["publication"] = package_page(page["publication"], panels, title, linked)
    project["activeBoard"] = project["boardPages"][0]["id"]
    save_json(file, project)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="New output directory")
    parser.add_argument("--checkout", type=Path, default=Path(__file__).resolve().parents[2])
    args = parser.parse_args()
    cli = args.checkout.resolve() / "studio" / "dist" / "cli.mjs"
    if not cli.is_file() or not shutil.which("node"):
        parser.error("Build Studio and make Node.js available before running this example.")
    root = args.directory.resolve()
    root.mkdir(parents=True)
    inputs = root / "sources"
    inputs.mkdir()

    def studio(command, *terms):
        subprocess.run(["node", str(cli), command, str(root), *map(str, terms)], check=True,
                       creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), stdout=subprocess.DEVNULL)

    studio("init", PROJECT)
    studio("board-page", "rename", "System performance")
    for i, setup in enumerate([PERFORMANCE, DISPATCH]):
        if i:
            studio("board-page", "add", "Zone dispatch")
        for name, kind, title, suffix, source, _ in setup:
            program = inputs / f"{name}.{suffix}"
            program.write_text(dedent(source).lstrip(), encoding="utf8")
            operation = inputs / "operation.json"
            save_json(operation, {"mode": "create", "kind": kind, "title": title})
            studio("native-apply", operation, program, "--trust-source")
        print("Built owner panels for", "system performance" if not i else "zone dispatch", flush=True)
    operation.unlink()
    finalize(root)
    studio("validate")
    print(root / "studio.json")


if __name__ == "__main__":
    main()
