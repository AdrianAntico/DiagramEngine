"""Build the four editable reference compositions with the public API."""
import json
from math import atan2, degrees, hypot
from dataclasses import asdict
from pathlib import Path
import sys
import runpy

from diagramengine import (
    CircuitParams, Code, Diagram, Edge, EdgeParams, EdgeStyleParams, EditorParams, EquipmentParams, Export,
    ProjectedRoute, ProjectionEmitterParams, ProjectionLightParams, ProjectionMaterialParams, ProjectionParams,
    ProjectionShadowParams, ProjectScene, SpatialPart, SurfaceParams,
    IsometricBlock, Node, NodeParams, NodeStyleParams, Open, PolarPlacement, PolarReadingParams,
    PolarScaleParams, RadialInstrument, Save, SignalBundle, ThemeParams,
)


def source_node(row):
    return Node(row["id"], row["label"], NodeParams=NodeParams(**row["geometry"]),
                NodeStyleParams=NodeStyleParams(**row["style"]))


def hud_instruments(rows):
    fixture = json.loads(Path(__file__).with_name("reference-hud.json").read_text(encoding="utf8"))
    retained, placements = [], []
    for row in rows:
        name, geometry = row["id"], row["geometry"]
        if name.startswith(("bearing-", "scale-fine-")):
            continue
        if name.startswith(("left-", "right-", "hud-anchor-")):
            x = geometry["x"] + geometry["width"] / 2 - 510
            y = geometry["y"] + geometry["height"] / 2 - 335
            placements.append(PolarPlacement(source_node(row), hypot(x, y) / 285, degrees(atan2(y, x))))
        else:
            retained.append(row)
    for group, label in enumerate(fixture["controls"]):
        angle = (166, 194, 346, 14)[group]
        for i in range(6):
            fill = ("#9CDEBF", "#F4B76C", "#447D70", "#549D8C", "#9CDEBF", "#294943")[i]
            n = Node(f"lamp-{group}-{i}", NodeParams=NodeParams(
                shape="path", width=36, height=30, z_index=132,
                path="M .39 .5 L .44 .38 L .56 .38 L .61 .5 L .56 .62 L .44 .62 Z"),
                NodeStyleParams=NodeStyleParams(fill=fill, border_color="#A0D5C1", border_width=.55, shadow=False))
            placements.append(PolarPlacement(n, 1.23, angle + (i - 2.5) * 3.0))
        n = Node(f"control-{group}", label, NodeParams=NodeParams(width=100, height=30, z_index=132),
                 NodeStyleParams=NodeStyleParams(fill="#102B2B", border_color="#5B9C8C",
                                                  color="#D4ECDD", font_size=9, shadow=False))
        placements.append(PolarPlacement(n, 1.43, angle))
    instrument = RadialInstrument("precision", 225, 50, diameter=570, rings=0, z_index=132,
                                  scales=[PolarScaleParams(**s) for s in fixture["scales"]],
                                  readings=[PolarReadingParams(**r) for r in fixture["readings"]],
                                  placements=placements)
    return retained + fixture["bezel"], instrument


def spatial_stack(filename):
    fixture = json.loads(Path(__file__).with_name(filename).read_text(encoding="utf8"))
    parts = []
    for raw in fixture["parts"]:
        fields = dict(raw)
        fields["attachments"] = tuple(SurfaceParams(**p) for p in fields.get("attachments", ()))
        fields["circuits"] = tuple(CircuitParams(**p) for p in fields.get("circuits", ()))
        if "equipment" in fields:
            fields["equipment"] = EquipmentParams(**fields["equipment"])
        if "finish" in fields:
            fields["finish"] = ProjectionMaterialParams(**fields["finish"])
        parts.append(SpatialPart(**fields))
    emitters = (
        ProjectionEmitterParams(position=(186, 52, 80), radius=155, color="#40BFFF", intensity=.78, parent="tier-stack.bus"),
        ProjectionEmitterParams(position=(108, 154, 68), radius=132, color="#795DFF", intensity=.75, parent="tier-stack.upper"),
    ) if filename == "reference-isometric-stack.json" else tuple(
        ProjectionEmitterParams(position=(67, 64, 39), radius=95, color=part.outline, intensity=.7, parent=part.parent)
        for part in parts if part.id.endswith(".processor")
    )
    light = ProjectionLightParams(direction=(.52, .22, 1), ambient=.32, diffuse=.68, emitters=emitters,
                                  shadow=ProjectionShadowParams(opacity=.54, layer=140))
    camera = ProjectionParams(**fixture["camera"], lighting=light)
    return parts, camera, tuple(ProjectedRoute(**route) for route in fixture["routes"])


def build(name, scene):
    builders = {'blocks': IsometricBlock, 'bundles': SignalBundle, 'radial': RadialInstrument}
    components = dict(scene["components"])
    parts = []
    rows = scene["nodes"]
    if name == "hud":
        rows, hud = hud_instruments(rows)
        parts.append(hud)
    if name == "neon":
        rows = [row for row in rows if not row["id"].startswith(("fabric.deck.", "health.detail"))
                and row["id"] != "health"]
        equipment = runpy.run_path(str(Path(__file__).with_name("projected-equipment.py")))
        hardware, camera = equipment["projected_hardware"](components.pop("blocks"), branches=True)
        components.pop("bundles", None)
        parts.append(hardware)
        parts.append({"nodes": equipment["infrastructure_panels"](), "edges": []})
    if name == "isometric":
        components = {}
        omitted = ("security.readout", "compute.readout", "gateway.readout", "cache.readout", "annotation.", "layer.fabric.")
        rows = [row for row in rows if not row["id"].startswith(omitted) and not row["id"].endswith(".placard")
                and not row["id"].startswith(("cable.", "streak."))
                and row["id"] not in {"firewall", "store", "compute", "logs", "cache", "gateway"}]
        spatial, camera, routes = spatial_stack("reference-isometric-stack.json")
        parts.append(ProjectScene(spatial, camera, routes=routes))
    if name == "holographic":
        spatial, camera, routes = spatial_stack("reference-photon-fabric.json")
        parts.append(ProjectScene(spatial, camera, routes=routes))
        components.pop("blocks", None)
        components.pop("bundles", None)
        bands = ("ingest.spine.", "release.spine.", "review.lower.", "input.upper.")
        rows = [row for row in rows if not row["id"].startswith(bands)]
    parts.extend(builders[kind](**params) for kind, rows in components.items() for params in rows)
    satellites = {"firewall", "store", "compute", "logs", "cache", "gateway"}
    def endpoint(id):
        if name == "neon" and id == "health":
            return "health.detail.front"
        return f"satellite.{id}.deck.top" if name == "isometric" and id in satellites else id

    return Diagram(
        nodes=[
            source_node(row)
            for row in rows
        ] + [node for part in parts for node in part['nodes']],
        edges=[
            Edge(row["id"], endpoint(row["source"]), endpoint(row["target"]),
                 EdgeParams=EdgeParams(**row["geometry"]),
                 EdgeStyleParams=EdgeStyleParams(**row["style"]))
            for row in scene["edges"]
        ] + [edge for part in parts for edge in part['edges']],
        id=name,
        title=scene["title"],
        metadata=(
            {"projectionCamera": json.loads(json.dumps(asdict(camera))),
             **({"telemetry": {"uptime": {"value": .96, "domain": [0, 1]},
                               "latency": {"value": 12, "domain": [0, 40]}}} if name == "neon" else {})}
            if name != "hud" else {}
        ),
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
