"""Build an editable projected equipment inset for the isometric study."""
from math import cos, sin, radians
from dataclasses import replace
from pathlib import Path
import json

from diagramengine import CircuitParams, EquipmentParams, InstrumentParams, Node, NodeParams, NodeStyleParams, PolarReadingParams, PolarScaleParams, RadialInstrument, ProjectedRoute, ProjectionEmitterParams, ProjectionLightParams, ProjectionMaterialParams, ProjectionParams, ProjectionShadowParams, ProjectScene, SpatialPart, SurfaceParams, SurfaceWaypoint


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


def infrastructure_panels():
    fixture = json.loads(Path(__file__).with_name("reference-neon-infrastructure.json").read_text(encoding="utf-8"))
    return telemetry_panel() + [
        Node("cloud.service." + key, label,
             NodeParams=NodeParams(x=x, y=y, width=55, height=30, z_index=128),
             NodeStyleParams=NodeStyleParams(fill="#173147", border_color=color,
                                             color=color, font_size=8, shadow=False))
        for key, label, x, y, color in fixture["cloud_services"]
    ]


def telemetry_panel():
    """Build two editable instrument displays from illustrative supplied values."""
    items = []
    for key, x, value, high, readout, caption, color in (
        ("uptime", 54, .96, 1, "96%", "UPTIME", "#77F7B8"),
        ("latency", 138, 12, 40, "12 ms", "LATENCY", "#73DBFF"),
    ):
        instrument = RadialInstrument(
            "health." + key, x, 470, diameter=64, rings=0, z_index=125,
            scales=[PolarScaleParams("track", .88, start=140, sweep=260, divisions=10,
                                     major_every=2, color="#315D71")],
            readings=[PolarReadingParams("reading", value, .79, thickness=.12, start=140,
                                         sweep=260, domain=(0, high), color=color)],
        )
        items.extend(instrument["nodes"])
        items.append(Node("health." + key + ".readout", readout,
                          NodeParams=NodeParams(x=x, y=486, width=64, height=30, z_index=129),
                          NodeStyleParams=NodeStyleParams(fill_opacity=0, border_width=0, color=color,
                                                          font_size=12, font_weight=700, shadow=False)))
        items.append(Node("health." + key + ".caption", caption,
                          NodeParams=NodeParams(x=x - 10, y=513, width=84, height=30, z_index=129),
                          NodeStyleParams=NodeStyleParams(fill_opacity=0, border_width=0, color=color,
                                                          font_size=8, shadow=False)))
    return items


def projected_hardware(blocks, branches=False):
    """Replace equipment footprints with editable spatial cabinets."""
    a, e = radians(38), radians(31)
    racks = []
    fixture = json.loads(Path(__file__).with_name("reference-neon-infrastructure.json").read_text(encoding="utf-8"))
    plans = fixture["banks"]

    def floor_point(x, y, height=0):
        y += height * cos(e)
        # Stabilize derived artwork coordinates across host math libraries.
        return (round(x * -sin(a) + y * cos(a) / sin(e), 9),
                round(x * cos(a) + y * sin(a) / sin(e), 9), height)

    plans_by_id = {plan["id"]: plan for plan in plans}
    for block in blocks:
        id = block["id"]
        if ".rack." not in id:
            continue
        prefix, index = id.split(".")[-3], int(id.rsplit(".", 1)[1])
        plan = plans_by_id[prefix]
        kind = plan["rack_kind"]
        width = block["width"]
        base = (*plan["positions"][index], 21)
        if prefix == "n" and index % 3 == 2:
            kind = "power"
        bays = {"compute": 6, "storage": 4, "network": 3, "power": 3}[kind]
        depth, breadth, height = {
            "compute": (.63, .62, 1.55), "storage": (.67, .64, 1.18),
            "network": (.73, .73, .65), "power": (.59, .68, 1.59),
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
    for plan in plans:
        prefix, ink, size = plan["id"], plan["color"], plan["size"]
        center = floor_point(*plan["center"])
        low = (center[0] - size[0] / 2, center[1] - size[1] / 2)
        group = "bank." + prefix
        banks[group] = low, size, ink
        infrastructure.extend((
            SpatialPart(group, kind="group", position=(*low, 0)),
            SpatialPart(group + ".foundation", parent=group, position=(-7, -7, 0),
                        size=(size[0] + 14, size[1] + 14, 6), material="#132737", outline=ink,
                        finish=ProjectionMaterialParams(.25, .61, tint=ink)),
            SpatialPart(group + ".riser", parent=group, position=(4, 4, 6),
                        size=(size[0] - 8, size[1] - 8, 4), material="#102334", outline="#355464"),
            SpatialPart(group + ".deck", parent=group, position=(0, 0, 10), size=(*size, 11),
                        material=plan["material"], outline=ink,
                        finish=ProjectionMaterialParams(.33, .89, tint=ink),
                        attachments=tuple(
                            SurfaceParams(f"edge-{face}-{i}", face, (.015, level, .97, .10),
                                          fill=ink, outline=ink)
                            for face in ("front", "right") for i, level in enumerate((.20, .55))
                        )),
            SpatialPart(group + ".conduit", parent=group, position=(2, 5, 21),
                        size=(12, size[1]-10, 10), material="#325171", outline=ink,
                        finish=ProjectionMaterialParams(.55, .75, opacity=.95, tint=ink)),
        ))
        racks = [replace(rack, parent=group)
                 if rack.id.startswith(prefix + ".rack.") else rack for rack in racks]
        for face, points in (
            ("front", ((size[0]+.7, 0, 17), (size[0]+.7, size[1], 17))),
            ("right", ((0, size[1]+.7, 17), (size[0], size[1]+.7, 17))),
        ):
            routes.append(ProjectedRoute(group+".rim-"+face, group+".deck."+face, group+".deck.top",
                         points, parent=group, color=ink, end_color="#F1FAFF", width=1.6, glow=6))
        infrastructure.append(SpatialPart(
            group + ".distribution", parent=group, position=(size[0] - 43, size[1] + 12, 8),
            size=(36, 19, 14), material="#203247", outline=ink,
            finish=ProjectionMaterialParams(.52, .86, tint=ink),
            circuits=(CircuitParams("terminals", "top", (.08, .12, .84, .76), branches=3, color=ink),),
        ))
        for lane in range(3):
            offset, z = 8 + 7 * lane, 8 + lane
            routes.append(ProjectedRoute(
                group + ".rail-" + str(lane), group + ".deck.top", group + ".conduit.front",
                ((20, 4, 24), (20, -offset, z), (size[0] + offset, -offset, z),
                 (size[0] + offset, size[1] + offset, z), (size[0] - 24, size[1] + offset, z),
                 (size[0] - 24, size[1] + 21, 21)),
                color=ink, width=2.2, parent=group, glow=5, end_color="#B2F6FF",
            ))
    for bank, name, position, ink in fixture["beacons"]:
        parent = "bank." + bank
        id = parent + ".indicator." + name
        x, y = position
        infrastructure.extend((
            SpatialPart(id, kind="group", parent=parent, position=(x, y, 21)),
            SpatialPart(id + ".socket", parent=id, size=(28, 28, 10),
                        material="#243343", outline=ink, finish=ProjectionMaterialParams(.45, .8, tint=ink)),
            SpatialPart(id + ".core", parent=id, position=(7, 7, 10), size=(14, 14, 25),
                        material=ink, outline="#CFFAFE",
                        finish=ProjectionMaterialParams(.57, .88, opacity=.75, tint=ink)),
            SpatialPart(id + ".sleeve", parent=id, position=(4, 4, 10), size=(20, 20, 30),
                        material=ink, outline=ink,
                        finish=ProjectionMaterialParams(.38, .75, opacity=.31, tint=ink)),
        ))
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
    for uplink in fixture["uplinks"]:
        bank = "bank." + uplink["bank"]
        low, size, _ = banks[bank]
        terminal = "uplink." + uplink["id"]
        tx, ty = uplink["target"]
        for lane, ink in enumerate(uplink["lanes"]):
            offset = (lane - 1) * 7
            endpoint = f"{terminal}.port-{lane}"
            target = floor_point(tx + offset, ty, 31)
            infrastructure.append(SpatialPart(
                endpoint, kind="junction", position=target, size=(5, 5, 5), material=ink, outline=ink,
            ))
            start = (low[0] + size[0] - 26 + 5 * lane, low[1] + size[1] + 22, 22)
            elbows = tuple(floor_point(x + offset, y + offset, 12) for x, y in uplink["elbows"])
            routes.append(ProjectedRoute(
                f"{terminal}.lane-{lane}", bank + ".distribution.top", endpoint,
                (start, *elbows, target), color=ink, width=2.25, glow=5.5,
            ))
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
            p = floor_point(x, y)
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
    lamps += tuple(ProjectionEmitterParams(
        (plan["size"][0] - 32, plan["size"][1] + 13, 26),
        radius=145, color=plan["color"], intensity=.84, parent="bank." + plan["id"],
    ) for plan in plans)
    camera = ProjectionParams(azimuth=38, elevation=31, layer=475, layer_step=.5, occlusion="opaque",
                              lighting=ProjectionLightParams((.6, .24, 1), .31, .69, lamps,
                                                             ProjectionShadowParams(opacity=.48)))
    return ProjectScene([*infrastructure, *racks], camera, routes=routes), camera
