"""Build an editable projected equipment inset for the isometric study."""
from math import cos, sin, radians
from dataclasses import replace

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
    racks = []
    profiles = {"c": "compute", "s": "storage", "n": "network",
                "store": "storage", "security": "network", "gateway": "network",
                "events": "power", "cache": "storage"}
    for block in blocks:
        id = block["id"]
        if ".rack." not in id and not id.startswith("hardware."):
            continue
        prefix, index = id.split(".")[-3], int(id.rsplit(".", 1)[1])
        kind = profiles.get(prefix if ".rack." in id else id.split(".")[1], "compute")
        width = block["width"]
        x = block["x"] + width * .19
        y = block["y"] + block["depth"] * .41 + block["height"] * .53
        base = (x * -sin(a) + y * cos(a) / sin(e),
                x * cos(a) + y * sin(a) / sin(e), 0)
        if prefix == "n" and index % 3 == 2:
            kind = "power"
        bays = {"compute": 6, "storage": 4, "network": 3, "power": 3}[kind]
        depth, breadth, height = {
            "compute": (.51, .53, 1.15), "storage": (.57, .63, .91),
            "network": (.65, .52, .58), "power": (.49, .51, 1.11),
        }[kind]
        vents = " ".join(f"M .08 {i/10:.1f} L .92 {i/10:.1f}" for i in range(1, 10))
        panel = SurfaceParams("side-intake", "right", (.17, .16, .66, .68),
                              fill="#142539", outline=block["border"], path=vents, fill_opacity=0)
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
        racks.append(SpatialPart(id, position=base, size=(width * depth, width * breadth, block["height"] * height),
                                 attachments=(panel,),
                                 material=block["top"], outline=block["border"], equipment=equipment,
                                 finish=ProjectionMaterialParams(.52 if kind == "network" else .34,
                                                                 .66, tint=block["border"]),
                                 circuits=(CircuitParams("fabric", "top", (.10, .10, .80, .80),
                                                        branches=4, color=block["border"]),) if index % 2 == 0 else ()))
    routes, infrastructure = [], []
    banks = {}
    bank_ids = ("c", "s", "n")
    for prefix, ink in zip(bank_ids, ("#67CEFF", "#7BE9B4", "#FFB56F")):
        members = [rack for rack in racks if rack.id.startswith(prefix + ".rack.")]
        if not members:
            continue
        low = [min(rack.position[i] for rack in members) - 12 for i in (0, 1)]
        size = [max(rack.position[i] + rack.size[i] for rack in members) - low[i] + 15 for i in (0, 1)]
        group = "bank." + prefix
        banks[group] = low, size, ink
        infrastructure.extend((
            SpatialPart(group, kind="group", position=(*low, 0)),
            SpatialPart(group + ".deck", parent=group, size=(*size, 12), material="#243B51", outline=ink,
                        finish=ProjectionMaterialParams(.31, .85, opacity=.96, tint=ink),
                        attachments=tuple(
                            SurfaceParams(f"edge-{face}-{i}", face, (.015, level, .97, .10),
                                          fill=ink, outline=ink)
                            for face in ("front", "right") for i, level in enumerate((.20, .55))
                        )),
            SpatialPart(group + ".conduit", parent=group, position=(2, 5, 12),
                        size=(12, size[1]-10, 10), material="#325171", outline=ink,
                        finish=ProjectionMaterialParams(.55, .75, opacity=.95, tint=ink)),
        ))
        racks = [replace(rack, parent=group, position=(rack.position[0]-low[0], rack.position[1]-low[1], 12))
                 if rack.id.startswith(prefix + ".rack.") else rack for rack in racks]
        for face, points in (
            ("front", ((size[0]+.7, 0, 8), (size[0]+.7, size[1], 8))),
            ("right", ((0, size[1]+.7, 8), (size[0], size[1]+.7, 8))),
        ):
            routes.append(ProjectedRoute(group+".rim-"+face, group+".deck."+face, group+".deck.top",
                         points, parent=group, color=ink, end_color="#F1FAFF", width=1.6, glow=6))
        for lane in range(3):
            x, z = 11 + 4*lane, 15 + 2*lane
            routes.append(ProjectedRoute(group + ".rail-" + str(lane), group + ".deck.top",
                         group + ".conduit.front", ((x, -6, z), (x, size[1]+6, z)),
                         color=ink, width=1.5, parent=group, glow=3.5, end_color="#D1F5FF"))
    for source, target in zip(banks, tuple(banks)[1:]):
        low, size, ink = banks[source]
        end, _, _ = banks[target]
        for lane in range(4):
            offset = 6 * lane
            start_y, end_y = low[1]+size[1]*.56+offset, end[1]+31+offset
            mid_x = (low[0]+size[0]+end[0]) / 2 + offset
            routes.append(ProjectedRoute(f"{source}.{target}.bridge-{lane}", source+".conduit.front",
                target+".deck.top", ((low[0]+size[0]-15, start_y, 20), (mid_x, start_y, 15),
                 (mid_x, end_y, 9), (end[0]+16, end_y, 20)), color=ink, end_color=banks[target][2],
                width=1.65, glow=5))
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
        (rack.size[0] + 16, rack.size[1] / 2, rack.size[2] * .65),
        radius=102, color=rack.outline, intensity=.72, parent=rack.id,
    ) for rack in racks[1::4] if rack.kind == "solid")
    camera = ProjectionParams(azimuth=38, elevation=31, layer=475, layer_step=.5, occlusion="painter",
                              lighting=ProjectionLightParams((.6, .24, 1), .31, .69, lamps,
                                                             ProjectionShadowParams(opacity=.48)))
    return ProjectScene([*infrastructure, *racks], camera, routes=routes), camera
