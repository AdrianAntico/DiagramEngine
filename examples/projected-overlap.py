from pathlib import Path
from diagramengine import Diagram, EquipmentParams, Export, Open, ProjectionParams, ProjectScene, Save, SpatialPart, SurfaceParams, Code

import sys

output = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("projected-overlap")
output.mkdir(parents=True, exist_ok=True)
parts = [
    SpatialPart("rack", size=(10, 200, 160), material="#264E7E",
        equipment=EquipmentParams(kind="compute", bays=5), attachments=(
            SurfaceParams(id="channel", face="front", rect=(.1, .89, .8, .07), path="M 0 .8 L .2 .8 L .35 .2 L 1 .2", fill_opacity=0),
        )),
    SpatialPart("gateway", position=(26, 75, 38), size=(16, 110, 63), material="#7160A3",
        equipment=EquipmentParams(kind="power", bays=2)),
]
scene = ProjectScene(parts, ProjectionParams(azimuth=0, elevation=0, zoom=2, origin=(90, 420), occlusion="opaque"))
doc = Diagram(scene["nodes"], scene["edges"], id="projected-overlap", title="Projected rack and gateway")
Save(doc, output / "overlap.json")
assert Open(output / "overlap.json") == doc
scope = {}
exec(Code(doc), scope)
assert scope["diagram"] == doc
Export(doc, output / "overlap.html")
Export(doc, output / "overlap.pptx")
