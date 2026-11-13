"""Build an editable projected equipment inset for the isometric study."""
from diagramengine import EquipmentParams, ProjectionParams, ProjectScene, SpatialPart, SurfaceParams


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
                       parent=root.id, material="#426B94", equipment=EquipmentParams("network", 5),
                       attachments=faces[:1])
    return ProjectScene([root, base, case], ProjectionParams(zoom=.76, origin=(910, 453)))
