"""Build the four editable reference compositions with the public API."""
import json
from pathlib import Path
import sys
import runpy

from diagramengine import (
    Code, Diagram, Edge, EdgeParams, EdgeStyleParams, EditorParams, Export,
    IsometricBlock, Node, NodeParams, NodeStyleParams, Open, RadialInstrument, Save, SignalBundle, ThemeParams,
)


def build(name, scene):
    builders = {'blocks': IsometricBlock, 'bundles': SignalBundle, 'radial': RadialInstrument}
    components = dict(scene["components"])
    parts = []
    if name in ("neon", "isometric"):
        equipment = runpy.run_path(str(Path(__file__).with_name("projected-equipment.py")))
        components["blocks"], hardware = equipment["projected_hardware"](components["blocks"], branches=name == "neon")
        parts.append(hardware)
        if name == "isometric":
            parts.append(equipment["projected_equipment"]())
    parts.extend(builders[kind](**params) for kind, rows in components.items() for params in rows)
    return Diagram(
        nodes=[
            Node(row["id"], row["label"],
                 NodeParams=NodeParams(**row["geometry"]),
                 NodeStyleParams=NodeStyleParams(**row["style"]))
            for row in scene["nodes"]
        ] + [node for part in parts for node in part['nodes']],
        edges=[
            Edge(row["id"], row["source"], row["target"],
                 EdgeParams=EdgeParams(**row["geometry"]),
                 EdgeStyleParams=EdgeStyleParams(**row["style"]))
            for row in scene["edges"]
        ] + [edge for part in parts for edge in part['edges']],
        id=name,
        title=scene["title"],
        ThemeParams=ThemeParams(mode=scene["mode"], font_family="Bahnschrift,Arial,sans-serif"),
        EditorParams=EditorParams(height=740, grid_visible=False, minimap=False),
    )


def main(output):
    output.mkdir(parents=True, exist_ok=True)
    fixture = Path(__file__).with_suffix(".json")
    for name, scene in json.loads(fixture.read_text(encoding="utf-8")).items():
        diagram = build(name, scene)
        native = output / (name + ".diagram.json")
        Save(diagram, native)
        reopened = Open(native)
        assert reopened == diagram
        (output / (name + ".py")).write_text(Code(reopened), encoding="utf-8")
        Export(reopened, output / (name + ".html"))
        Export(reopened, output / (name + ".pptx"))
        print(name, len(diagram["nodes"]), len(diagram["edges"]))


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else Path("reference-composition"))
