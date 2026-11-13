"""Build an editable projected equipment inset for the isometric study."""
from diagramengine import EquipmentParams, ProjectedRoute, ProjectionParams, ProjectScene, SpatialPart, SurfaceParams


def projected_equipment():
    faces = tuple(
        SurfaceParams("bay" + str(i), "front", (.14, .09 + i * .19, .72, .12),
                      fill="#152B48", outline="#68BFCF")
        for i in range(5)
    )
    root = SpatialPart("projected.control", position=(0, 0, 0), kind="group")
    base = SpatialPart("projected.plinth", size=(85, 66, 9), parent=root.id,
                       material="#28496B")
    case = SpatialPart("projected.cabinet", position=(10, 8, 9), size=(62, 48, 95),
                       parent=root.id, material="#426B94", equipment=EquipmentParams("network", 5, bay_kinds=("compute", "network", "storage", "power", "network"),
                                                 waveform=(0, .34, .19, .62, .47, .81), bay_gap=.22, recess=.09),
                       attachments=faces[:1])
    route = ProjectedRoute("projected.control.link", "projected.plinth.front", "projected.cabinet.front",
                           ((70, -18, 13), (-10, -18, 35), (105, 64, 77)), color="#A8EFFF")
    return ProjectScene([root, base, case], ProjectionParams(zoom=.76, origin=(850, 412), occlusion="opaque", layer=300), routes=[route])
