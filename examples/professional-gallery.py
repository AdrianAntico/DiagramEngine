from pathlib import Path
import sys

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
output = Path(sys.argv[1] if len(sys.argv) > 1 else "diagramengine-gallery")
output.mkdir(parents=True, exist_ok=True)
for name, (starter, accent) in gallery.items():
    diagram = Template(starter, ThemeParams=ThemeParams(accent=accent), id=name)
    Save(diagram, output / f"{name}.diagram.json")
    Export(diagram, output / f"{name}.html")
    Export(diagram, output / f"{name}-reader.html", mode="reader")
    Export(diagram, output / f"{name}.pptx")
