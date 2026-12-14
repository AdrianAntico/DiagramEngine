from pathlib import Path
import argparse

from diagramengine import Export, Save, Template, ThemeParams

gallery = {
    "executive-process": ("release", "#235789"),
    "cross-functional-bpmn": ("purchase-approval", "#186761"),
    "software-architecture": ("cloud", "#364a89"),
    "database-erd": ("order-erd", "#20685d"),
    "class-uml": ("release-uml", "#614585"),
    "organization": ("organization", "#375c92"),
    "scientific-relationships": ("causal-hypothesis", "#3d5e48"),
    "strategy-map": ("strategy-map", "#814b26"),
}
parser = argparse.ArgumentParser()
parser.add_argument("output", type=Path, nargs="?", default=Path("diagramengine-gallery"))
parser.add_argument("--reader-only", action="store_true")
args = parser.parse_args()
output = args.output
output.mkdir(parents=True, exist_ok=True)
for name, (starter, accent) in gallery.items():
    diagram = Template(starter, ThemeParams=ThemeParams(accent=accent), id=name)
    Save(diagram, output / f"{name}.diagram.json")
    Export(diagram, output / f"{name}-reader.html", mode="reader")
    if not args.reader_only:
        Export(diagram, output / f"{name}.html")
        Export(diagram, output / f"{name}.pptx")
