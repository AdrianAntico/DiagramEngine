"""Build an editable projected equipment inset for the isometric study."""
from math import cos, sin, radians

from diagramengine import CircuitParams, EquipmentParams, InstrumentParams, ProjectedRoute, ProjectionEmitterParams, ProjectionLightParams, ProjectionMaterialParams, ProjectionParams, ProjectionShadowParams, ProjectScene, SpatialPart, SurfaceParams, SurfaceWaypoint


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
    return ProjectScene([root, base, case], ProjectionParams(zoom=.76, origin=(888, 400), occlusion="opaque", layer=480), routes=[route])


def projected_hardware(blocks, branches=False):
    """Replace equipment footprints with editable spatial cabinets."""
    a, e = radians(38), radians(31)
    racks, decks = [], []
    profiles = {"c": "compute", "s": "storage", "n": "network",
                "store": "storage", "security": "network", "gateway": "network",
                "events": "power", "cache": "storage"}
    for block in blocks:
        id = block["id"]
        if ".rack." not in id and not id.startswith("hardware."):
            decks.append(block)
            continue
        prefix, index = id.split(".")[-3], int(id.rsplit(".", 1)[1])
        kind = profiles.get(prefix if ".rack." in id else id.split(".")[1], "compute")
        width = block["width"]
        x = block["x"] + width * .19
        y = block["y"] + block["depth"] * .41 + block["height"] * .53
        base = (x * -sin(a) + y * cos(a) / sin(e),
                x * cos(a) + y * sin(a) / sin(e), 0)
        bays = 3 if kind == "power" else 4 + index % 2
        variants = [kind] * bays
        if index % 3 == 0 and kind != "power":
            variants[-1] = "power"
        displays = (
            InstrumentParams(1, "gauge", (.66,), color=block["border"]),
            InstrumentParams(2, "counter", (12 + index,), domain=(0, 24), color=block["border"]),
            InstrumentParams(3, "status", text="READY", color=block["border"]),
        ) if index % 3 == 0 else ()
        if "power" in variants and bays > 3:
            displays += (InstrumentParams(bays, "waveform", (0, .28, .64, .45, .58, .32)),)
        equipment = EquipmentParams(
            kind, bays, bay_kinds=tuple(variants), displays=displays,
            bay_gap=.2, bay_inset=.09, bay_depth=.09 + .025 * (index % 3),
            module_scale=(1 - .1 * (index % 3), .94 + .1 * (index % 2)),
        )
        racks.append(SpatialPart(id, position=base, size=(width * .46, width * .5, block["height"] * .92),
                                 material=block["top"], outline=block["border"], equipment=equipment,
                                 finish=ProjectionMaterialParams(.52 if kind == "network" else .34,
                                                                 .66, tint=block["border"]),
                                 circuits=(CircuitParams("fabric", "top", (.10, .10, .80, .80),
                                                        branches=4, color=block["border"]),) if index % 2 == 0 else ()))
    routes = []
    for rack in racks[::3]:
        def point(face, u, v):
            return SurfaceWaypoint(rack.id, face, (u, v))

        for index, offset in enumerate((.20, .29, .38)):
            routes.append(ProjectedRoute(
                f"{rack.id}.feed-{index}", rack.id + ".front", rack.id + ".top",
                color=rack.outline, width=.85, surface_points=(
                    point("front", offset, .28),
                    point("front", offset, 1),
                    point("top", 1, offset),
                    point("top", .47, offset),
                    point("top", .47, .82),
                    point("top", .13, .82),
                ),
            ))
    if branches:
        def junction(id, x, y, hue):
            p = (x * -sin(a) + y * cos(a) / sin(e), x * cos(a) + y * sin(a) / sin(e), 0)
            racks.append(SpatialPart(id, position=p, size=(12, 12, 12), kind="junction", material=hue, outline=hue))
            return p

        nodes = [
            ("optic.input", 342, 317, "#35BEEC"), ("optic.split", 429, 343, "#35BEEC"),
            ("optic.transit", 575, 281, "#9D89F4"), ("optic.service", 614, 358, "#74ECC1"),
            ("optic.merge", 755, 316, "#89E3FF"), ("optic.egress", 845, 226, "#89E3FF"),
        ]
        points = {id: junction(id, x, y, hue) for id, x, y, hue in nodes}
        for start, end, color in (
            ("input", "split", "#4FDDFF"), ("split", "transit", "#AA8CFF"),
            ("split", "service", "#74ECC1"), ("transit", "merge", "#AA8CFF"),
            ("service", "merge", "#74ECC1"), ("merge", "egress", "#89E3FF"),
        ):
            source, target = "optic." + start, "optic." + end
            routes.append(ProjectedRoute("optic." + start + "-" + end, source, target,
                                         (points[source], points[target]), color=color, width=2.8))
    lamps = tuple(ProjectionEmitterParams(
        (rack.position[0] + rack.size[0] + 16, rack.position[1] + rack.size[1] / 2, rack.size[2] * .65),
        radius=102, color=rack.outline, intensity=.72,
    ) for rack in racks[1::4] if rack.kind == "solid")
    return decks, ProjectScene(racks, ProjectionParams(azimuth=38, elevation=31, layer=475,
                                                       layer_step=.5, occlusion="opaque",
                                                       lighting=ProjectionLightParams((.6, .24, 1), .31, .69, lamps,
                                                                                      ProjectionShadowParams(opacity=.48))),
                              routes=routes)
