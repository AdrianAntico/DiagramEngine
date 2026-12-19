"""Build an editable projected equipment inset for the isometric study."""
from math import cos, sin, radians
from dataclasses import replace
from pathlib import Path
import json

from diagramengine import CircuitParams, EquipmentParams, InstrumentParams, Node, NodeParams, NodeStyleParams, ProjectedRoute, ProjectionEmitterParams, ProjectionLightParams, ProjectionMaterialParams, ProjectionParams, ProjectionShadowParams, ProjectScene, SpatialPart, SurfaceParams, SurfacePort, SurfaceWaypoint


def projected_equipment():
    faces = tuple(
        SurfaceParams(id="bay" + str(i), face="front", rect=(.14, .09 + i * .19, .72, .12),
                      fill="#152B48", outline="#68BFCF")
        for i in range(5)
    )
    root = SpatialPart("projected.control", position=(0, 0, 0), kind="group")
    base = SpatialPart("projected.plinth", size=(85, 66, 9), parent=root.id,
                       material="#28496B")
    case = SpatialPart("projected.cabinet", position=(10, 8, 9), size=(62, 48, 95),
                       parent=root.id, material="#426B94", equipment=EquipmentParams(kind="network", bays=5, bay_kinds=("compute", "network", "storage", "power", "network"),
                                                 waveform=(0, .34, .19, .62, .47, .81), bay_gap=.22, recess=.09),
                       attachments=faces[:1])
    route = ProjectedRoute("projected.control.link", "projected.plinth.front", "projected.cabinet.front",
                           ((70, -18, 13), (-10, -18, 35), (105, 64, 77)), color="#A8EFFF")
    return ProjectScene([root, base, case], ProjectionParams(zoom=.76, origin=(888, 400), occlusion="opaque", layer=480), routes=[route])


def infrastructure_panels():
    fixture = json.loads(Path(__file__).with_name("reference-neon-infrastructure.json").read_text(encoding="utf-8"))
    return [
        Node("cloud.service." + key, label,
             NodeParams=NodeParams(x=x, y=y, width=55, height=30, z_index=128),
             NodeStyleParams=NodeStyleParams(fill="#173147", border_color=color,
                                             color=color, font_size=8, shadow=False))
        for key, label, x, y, color in fixture["cloud_services"]
    ]


def telemetry_fascia(position):
    details = [
        SurfaceParams(id="screen", face="front", rect=(.035, .07, .93, .86), fill="#0A2436", outline="#54C6DD"),
        SurfaceParams(id="heading", face="front", rect=(.10, .75, .80, .17), label="SYSTEM HEALTH",
                      fill="#133749", outline="#58B7C9"),
        SurfaceParams(id="status", face="front", rect=(.11, .09, .79, .13), label="INGRESS ONLINE",
                      fill="#16473F", outline="#58BBA8"),
    ]
    def arc(fraction):
        points = []
        for i in range(25):
            angle = radians(150 + i * 240 * fraction / 24)
            points.append(f"{'L' if i else 'M'} {.5 + .44*cos(angle):.6f} {.5 - .44*sin(angle):.6f}")
        return " ".join(points)

    for key, x, fraction, reading, color in (
        ("uptime", .12, .96, "96%", "#77F7B8"),
        ("latency", .56, 12 / 40, "12 ms", "#73DBFF"),
    ):
        rect = (x, .28, .32, .41)
        details.extend((
            SurfaceParams(id=key + ".track", face="front", rect=rect, outline="#37627A", fill_opacity=0,
                          path=arc(1)),
            SurfaceParams(id=key + ".gauge", face="front", rect=rect, outline=color, fill_opacity=0, path=arc(fraction)),
            SurfaceParams(id=key + ".readout", face="front", rect=(x, .31, .32, .25), label=reading,
                          fill="#0A2436", outline="#0A2436", fill_opacity=0),
        ))
    for i, color in enumerate(("#63FFD2", "#75D6FF", "#FFBF78")):
        details.append(SurfaceParams(id=f"led-{i}", face="right", rect=(.18 + i*.23, .21, .12, .15),
                                    fill=color, outline=color))
    return SpatialPart("health.detail", position=position, size=(12, 222, 128),
                       rotation=(0, -12, 17), material="#19465A", outline="#7CEAF0",
                       attachments=tuple(details),
                       surface_ports=tuple(SurfacePort(f"input-{lane}", "right", (u, .71), "#64DDF4")
                                           for lane, u in enumerate((.2, .5, .8))),
                       finish=ProjectionMaterialParams(reflection=.58, rim=.88, tint="#77DDEB"))


def projected_hardware(blocks, branches=False):
    """Replace equipment footprints with editable spatial cabinets."""
    a, e = radians(38), radians(31)
    racks = []
    fixture = json.loads(Path(__file__).with_name("reference-neon-infrastructure.json").read_text(encoding="utf-8"))
    plans = fixture["banks"]

    view_origin = (510, 325)
    focus = (round(view_origin[0] * -sin(a) + view_origin[1] * cos(a) / sin(e), 9),
             round(view_origin[0] * cos(a) + view_origin[1] * sin(a) / sin(e), 9), 0)
    distance = 2800

    def floor_point(x, y, height=0):
        # Intersect the camera ray with the specified world elevation.
        dx, dy = x - view_origin[0], y - view_origin[1]
        depth = (height + dy * cos(e)) / (sin(e) + dy * cos(e) / distance)
        ratio = 1 - depth / distance
        along = dy * ratio * sin(e) + depth * cos(e)
        # Stabilize derived artwork coordinates across host math libraries.
        return (round(focus[0] - dx * ratio * sin(a) + along * cos(a), 9),
                round(focus[1] + dx * ratio * cos(a) + along * sin(a), 9), height)

    def yaw_point(x, y, angle):
        a = radians(angle)
        return (round(x * cos(a) - y * sin(a), 9),
                round(x * sin(a) + y * cos(a), 9))

    def bank_point(bank, point):
        origin, angle = bank
        x, y = yaw_point(*point[:2], angle)
        return (origin[0] + x, origin[1] + y, origin[2] + point[2])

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
        panel = SurfaceParams(id="side-intake", face="right", rect=(.17, .16, .66, .68),
                              fill="#142539", outline=block["border"], path=vents, fill_opacity=0)
        variants = [kind] * bays
        if index % 3 == 0 and kind != "power":
            variants[-1] = "power"
        displays = (
            InstrumentParams(bay=1, kind="gauge", values=(.66,), color=block["border"]),
            InstrumentParams(bay=2, kind="counter", values=(12 + index,), domain=(0, 24), color=block["border"]),
            InstrumentParams(bay=3, kind="status", text="READY", color=block["border"]),
        ) if index % 3 == 0 else ()
        if "power" in variants and bays > 3:
            displays += (InstrumentParams(bay=bays, kind="waveform", values=(0, .28, .64, .45, .58, .32)),)
        equipment = EquipmentParams(
            kind=kind, bays=bays, bay_kinds=tuple(variants), displays=displays,
            bay_gap=.2, bay_inset=.09, bay_depth=.09 + .025 * (index % 3),
            module_scale=(1 - .1 * (index % 3), .94 + .1 * (index % 2)),
        )
        size = (width * depth, width * breadth, block["height"] * height)
        rotation = (0, 0, 0)
        if prefix == "n" and index == 3:
            rotation = (-11, 9, -14)
            base = (base[0] - 4, base[1] + 5, 35)
        racks.append(SpatialPart(id, position=base, size=size, rotation=rotation,
                                 attachments=(panel,),
                                 material=block["top"], outline=block["border"], equipment=equipment,
                                 finish=ProjectionMaterialParams(reflection=.52 if kind == "network" else .34,
                                                                 rim=.66, tint=block["border"]),
                                 circuits=(CircuitParams(id="fabric", face="top", rect=(.10, .10, .80, .80),
                                                        branches=4, color=block["border"]),) if index % 2 == 0 else ()))
    routes = []
    infrastructure = [telemetry_fascia(floor_point(50, 574))]
    banks = {}
    for plan in plans:
        prefix, ink, size = plan["id"], plan["color"], plan["size"]
        angle = plan["yaw"]
        center = floor_point(*plan["center"], plan["elevation"])
        dx, dy = yaw_point(size[0] / 2, size[1] / 2, angle)
        origin = (center[0] - dx, center[1] - dy, center[2])
        group = "bank." + prefix
        banks[group] = (origin, angle), size, ink
        infrastructure.extend((
            SpatialPart(group, kind="group", position=origin, rotation=(0, 0, angle)),
            SpatialPart(group + ".foundation", parent=group, position=(-7, -7, 0),
                        size=(size[0] + 14, size[1] + 14, 6), material="#132737", outline=ink,
                        finish=ProjectionMaterialParams(reflection=.25, rim=.61, tint=ink)),
            SpatialPart(group + ".riser", parent=group, position=(4, 4, 6),
                        size=(size[0] - 8, size[1] - 8, 4), material="#102334", outline="#355464"),
            SpatialPart(group + ".deck", parent=group, position=(0, 0, 10), size=(*size, 11),
                        material=plan["material"], outline=ink,
                        finish=ProjectionMaterialParams(reflection=.33, rim=.89, tint=ink),
                        attachments=tuple(
                            SurfaceParams(id=f"edge-{face}-{i}", face=face, rect=(.015, level, .97, .10),
                                          fill=ink, outline=ink)
                            for face in ("front", "right") for i, level in enumerate((.20, .55))
                        ),
                        surface_ports=tuple(SurfacePort(f"receive-{i}", "top", ((15+6*i)/size[0], 3/size[1]), ink)
                                            for i in range(4)) if prefix != "c" else ()),
            SpatialPart(group + ".conduit", parent=group, position=(2, 5, 21),
                        size=(12, size[1]-10, 10), material="#325171", outline=ink,
                        finish=ProjectionMaterialParams(reflection=.55, rim=.75, opacity=.95, tint=ink)),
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
            finish=ProjectionMaterialParams(reflection=.52, rim=.86, tint=ink),
            circuits=(CircuitParams(id="terminals", face="top", rect=(.08, .12, .84, .76), branches=3, color=ink),),
            surface_ports=tuple(SurfacePort(f"lane-{lane}", "top", (.23 + .27 * (lane % 3), .26 + .48 * (lane // 3)), ink)
                                for lane in range(6)),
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
    infrastructure.append(SpatialPart(
        "bank.n.console-mount", parent="bank.n", position=(89, 108, 21),
        size=(29, 38, 14), material="#3C3941", outline="#C28C61",
    ))

    for bank, name, position, ink in fixture["beacons"]:
        parent = "bank." + bank
        id = parent + ".indicator." + name
        x, y = position
        infrastructure.extend((
            SpatialPart(id, kind="group", parent=parent, position=(x, y, 21)),
            SpatialPart(id + ".socket", parent=id, size=(28, 28, 10),
                        material="#243343", outline=ink, finish=ProjectionMaterialParams(reflection=.45, rim=.8, tint=ink)),
            SpatialPart(id + ".core", parent=id, position=(7, 7, 10), size=(14, 14, 25),
                        material=ink, outline="#CFFAFE",
                        finish=ProjectionMaterialParams(reflection=.57, rim=.88, opacity=.75, tint=ink)),
            SpatialPart(id + ".sleeve", parent=id, position=(4, 4, 10), size=(20, 20, 30),
                        material=ink, outline=ink,
                        finish=ProjectionMaterialParams(reflection=.38, rim=.75, opacity=.31, tint=ink)),
        ))
    for source, target in zip(banks, tuple(banks)[1:]):
        _, size, ink = banks[source]
        end_color = banks[target][2]
        for lane in range(4):
            id = f"{source}.{target}.bridge-{lane}"
            offset = 6 * lane
            start = bank_point(banks[source][0], (size[0] - 23, size[1] + 15 + offset, 20))
            end = bank_point(banks[target][0], (15 + offset, 3, 20))
            mid_x = (start[0] + end[0]) / 2 + offset
            routes.append(ProjectedRoute(
                id, f"{source}.distribution.lane-{lane}", f"{target}.deck.receive-{lane}",
                ((mid_x, start[1], 15), (mid_x, end[1], 9)),
                color=ink, end_color=end_color, width=1.65, glow=5,
            ))
    for uplink in fixture["uplinks"]:
        bank = "bank." + uplink["bank"]
        _, size, _ = banks[bank]
        terminal = "uplink." + uplink["id"]
        tx, ty = uplink["target"]
        for lane, ink in enumerate(uplink["lanes"]):
            offset = (lane - 1) * 7
            endpoint = f"{terminal}.port-{lane}"
            target = floor_point(tx + offset, ty, 31)
            infrastructure.append(SpatialPart(
                endpoint, kind="junction", position=target, size=(5, 5, 5), material=ink, outline=ink,
            ))
            elbows = tuple(floor_point(x + offset, y + offset, 12) for x, y in uplink["elbows"])
            routes.append(ProjectedRoute(
                f"{terminal}.lane-{lane}", f"{bank}.distribution.lane-{lane + 3}", endpoint,
                (*elbows, target), color=ink, width=2.25, glow=5.5,
            ))
    for lane, color in enumerate(("#5CEEFF", "#79D9FF", "#D17EFF")):
        offset = lane * 7
        routes.append(ProjectedRoute(
            f"health.cable-{lane}", f"bank.c.distribution.lane-{lane}", f"health.detail.input-{lane}",
            tuple(floor_point(x, y + offset, 5) for x, y in ((230, 371), (169, 399), (187, 444), (257, 486))),
            color=color, width=2.2, glow=5.5,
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
        position=(rack.size[0] + 16, rack.size[1] / 2, rack.size[2] * .65),
        radius=102, color=rack.outline, intensity=.72, parent=rack.id,
    ) for rack in racks[1::4] if rack.kind == "solid")
    lamps += tuple(ProjectionEmitterParams(
        position=(plan["size"][0] - 32, plan["size"][1] + 13, 26),
        radius=145, color=plan["color"], intensity=.84, parent="bank." + plan["id"],
    ) for plan in plans)
    lamps += (
        ProjectionEmitterParams(position=(40, 110, 85), radius=180, color="#46F5F3", intensity=.91, parent="health.detail"),
        ProjectionEmitterParams(position=(96, 89, 105), radius=159, color="#58E8FF", intensity=.86, parent="bank.c"),
        ProjectionEmitterParams(position=(130, 145, 80), radius=155, color="#70FFAC", intensity=.87, parent="bank.s"),
        ProjectionEmitterParams(position=(95, 136, 88), radius=141, color="#FFC276", intensity=.86, parent="bank.n"),
    )
    camera = ProjectionParams(mode="perspective", azimuth=38, elevation=31,
                              origin=view_origin, focus=focus, distance=distance,
                              layer=475, layer_step=.5, occlusion="opaque",
                              lighting=ProjectionLightParams(direction=(.6, .24, 1), ambient=.31, diffuse=.69, emitters=lamps,
                                                             shadow=ProjectionShadowParams(opacity=.48)))
    return ProjectScene([*infrastructure, *racks], camera, routes=routes), camera
