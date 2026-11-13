from dataclasses import replace

import pytest

from diagramengine import (
    Code, Diagram, Edge, Node, Open, ProjectionParams, ProjectScene, Save,
    SpatialPart, SurfaceParams, Update,
)


def test_projected_scene_preserves_ids_anchors_and_exact_metadata(tmp_path):
    base = SpatialPart("deck", kind="group")
    rack = SpatialPart("rack", position=(60, 20, 30), size=(60, 42, 120), parent="deck",
                       attachments=(SurfaceParams("instrument", "front", (.13, .2, .7, .5)),))
    camera = ProjectionParams(origin=(400, 320))
    initial = ProjectScene([base, rack], camera)
    doc = Diagram([*initial["nodes"], Node("sink", metadata={"reading": 1.0000000000000002})],
                  [Edge("wire", "rack.front", "sink")], id="projection")
    first = {n["id"]: n for n in doc["nodes"]}
    edited = Update(doc, target="rack.instrument", label="Prepared reading")
    result = ProjectScene(
        [replace(base, position=(20, 11, 10), rotation=(0, 0, 14), scale=(1.2, 1, .8)), rack],
        replace(camera, mode="perspective", azimuth=29), document=edited,
    )
    latest = {n["id"]: n for n in result["nodes"]}
    assert set(first) == set(latest)
    assert first["rack.instrument"]["NodeParams"] != latest["rack.instrument"]["NodeParams"]
    assert latest["rack.instrument"]["label"] == "Prepared reading"
    assert latest["rack"]["NodeParams"]["parent"] == "deck"
    assert latest["sink"] == first["sink"]
    assert result["edges"] == doc["edges"]

    path = tmp_path / "projected.json"
    Save(result, path)
    assert Open(path) == result
    scope = {}
    exec(Code(result), scope)
    assert scope["diagram"] == result


def test_projection_modes_and_refusal():
    part = SpatialPart("rack", position=(30, 20, 10))
    positions = []
    for mode in ("isometric", "oblique", "perspective"):
        by_id = {n["id"]: n for n in ProjectScene([part], ProjectionParams(mode=mode))["nodes"]}
        positions.append(by_id["rack.top"]["NodeParams"]["vertices"])
        assert by_id["rack.bottom"]["NodeStyleParams"]["opacity"] == 0
    assert len({str(v) for v in positions}) == 3
    with pytest.raises(ValueError, match="cyclic"):
        ProjectScene([replace(part, parent=part.id)])
    with pytest.raises(ValueError, match="near plane"):
        ProjectScene([part], ProjectionParams(mode="perspective", distance=3))
def test_equipment_is_editable_and_tracks_surface_dimensions():
    from diagramengine import EquipmentParams
    rack = SpatialPart("rack", equipment=EquipmentParams("storage", 4))
    next_rack = replace(rack, size=(100, 120, 140))
    first = {n["id"]: n for n in ProjectScene([rack])["nodes"]}
    second = {n["id"]: n for n in ProjectScene([next_rack])["nodes"]}
    assert set(first) == set(second)
    assert first["rack.module-1-2"]["NodeParams"] != second["rack.module-1-2"]["NodeParams"]
    assert first["rack.indicator-3"]["NodeParams"]["parent"] == "rack"
    assert len([name for name in first if ".bay-" in name]) == 4

def test_projected_route_partial_occlusion_keeps_native_endpoint_identity():
    from diagramengine import ProjectedRoute
    camera = ProjectionParams(azimuth=0, elevation=0)
    solid = SpatialPart("rack", size=(100, 100, 100))
    behind = ProjectedRoute("wire", "rack.front", "rack.back",
                            ((-10, -50, 50), (-10, 150, 50)))
    ahead = replace(behind, points=((110, -50, 50), (110, 150, 50)))
    first = ProjectScene([solid], camera, routes=[behind])
    second = ProjectScene([solid], camera, routes=[ahead])
    intervals = lambda value: [n["metadata"]["interval"] for n in value["nodes"]
                               if "interval" in n["metadata"]]
    assert intervals(first) == [[0, .25], [.75, 1]]
    assert intervals(second) == [[0, 1]]
    doc = Diagram(first["nodes"], first["edges"])
    result = ProjectScene([solid], camera, document=doc)
    assert result["edges"] == doc["edges"]
    assert intervals(result) == intervals(first)


def test_convex_foreground_clips_rear_face_and_surface_details(tmp_path):
    rear = SpatialPart("rear", size=(10, 100, 100), attachments=(
        SurfaceParams("trace", "front", (.2, .2, .6, .6), path="M 0 0 L 1 1", fill_opacity=0),
    ))
    front = SpatialPart("front", position=(20, 40, 30), size=(10, 40, 40))
    camera = ProjectionParams(azimuth=0, elevation=0, occlusion="opaque")
    parts = [rear, front]
    first = ProjectScene(parts, camera)
    native = {n["id"]: n for n in first["nodes"]}
    assert native["rear.front"]["NodeParams"]["clip_path"].count(" Z") == 4
    assert native["rear.trace"]["NodeParams"]["clip_path"]
    assert native["rear.trace"]["NodeParams"]["shape"] == "path"
    assert not native["front.front"]["NodeParams"]["clip_path"]
    doc = Diagram(first["nodes"], first["edges"])
    path = tmp_path / "opaque.json"
    Save(doc, path)
    assert Open(path) == doc
    scope = {}
    exec(Code(doc), scope)
    assert scope["diagram"] == doc
    next_doc = ProjectScene([rear, replace(front, position=(-20, 40, 30))], camera, document=doc)
    nodes = {n["id"]: n for n in next_doc["nodes"]}
    assert set(nodes) == set(native)
    assert not nodes["rear.front"]["NodeParams"]["clip_path"]
    assert nodes["front.front"]["NodeStyleParams"]["opacity"] == 0
    with pytest.raises(ValueError, match="occlusion"):
        ProjectScene(parts, replace(camera, occlusion="unknown"))


def test_equipment_models_expose_distinct_native_details():
    from diagramengine import EquipmentParams

    kinds = {"compute": "fan", "storage": "handle", "network": "trace", "power": "wave"}
    parts = [SpatialPart(kind, position=(0, i * 90, 0),
                         equipment=EquipmentParams(kind, 2)) for i, kind in enumerate(kinds)]
    nodes = {n["id"]: n for n in ProjectScene(parts)["nodes"]}
    for kind, name in kinds.items():
        detail = nodes[f"{kind}.{name}-1"]
        assert detail["NodeParams"]["shape"] == "path"
        assert detail["NodeParams"]["parent"] == kind


def test_bay_insets_and_recess_are_projected_geometry():
    from diagramengine import EquipmentParams

    part = SpatialPart("rack", equipment=EquipmentParams(bays=2, recess=.1))
    camera = ProjectionParams(azimuth=0, elevation=0)
    original = ProjectScene([part], camera)
    inset = replace(part, equipment=replace(part.equipment, bay_inset=.25))
    edited = ProjectScene([inset], camera, document=Diagram(original["nodes"], original["edges"]))
    by_id = lambda doc: {n["id"]: n["NodeParams"] for n in doc["nodes"]}
    before, after = by_id(original), by_id(edited)
    assert before.keys() == after.keys()
    assert before["rack.bay-0"]["width"] > after["rack.bay-0"]["width"]
    assert before["rack.recess-rim-0"]["path"]
    assert after["rack.recess-shadow-0"]["path"]
    with pytest.raises(ValueError, match="Invalid EquipmentParams"):
        ProjectScene([replace(part, equipment=replace(part.equipment, recess=.3))], camera)


def test_mixed_bays_and_supplied_waveform_survive_reprojection():
    from diagramengine import EquipmentParams

    readings = (-0.0, .25, .125, .875, 1.0000000000000002)
    equipment = EquipmentParams("compute", 4, bay_kinds=("compute", "storage", "network", "power"),
                                waveform=readings, waveform_domain=(0, 1.0000000000000002))
    part = SpatialPart("rack", equipment=equipment)
    camera = ProjectionParams(azimuth=0, elevation=0)
    result = ProjectScene([part], camera)
    doc = Diagram(result["nodes"], result["edges"])
    moved = ProjectScene([replace(part, position=(0, 20, 10))], camera, document=doc)
    nodes = {node["id"]: node for node in moved["nodes"]}
    assert {f"rack.{key}" for key in ("fan-0", "handle-1", "trace-2", "wave-3")} <= nodes.keys()
    assert nodes["rack.wave-3"]["NodeParams"]["path"].count(" L ") == len(readings)-1
    recorded = nodes["rack"]["metadata"]["projectedPart"]["equipment"]["waveform"]
    assert [v.hex() for v in readings] == [float(v).hex() for v in recorded]
    with pytest.raises(ValueError, match="Invalid EquipmentParams"):
        ProjectScene([replace(part, equipment=replace(equipment, waveform_domain=(0, 1)))], camera)


def test_spatial_recesses_and_independent_instruments(tmp_path):
    from diagramengine import EquipmentParams, InstrumentParams

    values = (-0.0, .5, 1.0000000000000002)
    config = EquipmentParams(bays=4, bay_depth=.12, displays=(
        InstrumentParams(1, "gauge", (0,)),
        InstrumentParams(2, "counter", (42,), domain=(0, 100)),
        InstrumentParams(3, "status", text="READY"),
        InstrumentParams(4, "waveform", values, domain=(0, values[-1])),
    ))
    part = SpatialPart("rack", size=(70, 110, 220), equipment=config)
    camera = ProjectionParams(azimuth=35, elevation=24, layer=475, layer_step=.5)
    scene = ProjectScene([part], camera)
    doc = Diagram(scene["nodes"], scene["edges"])
    by_id = lambda d: {n["id"]: n for n in d["nodes"]}
    nodes = by_id(doc)
    assert nodes["rack.front"]["NodeParams"]["path"].count(" Z") == 5
    assert sum(".well-" in n for n in nodes) == 16
    assert nodes["rack.bay-0"]["NodeParams"]["clip_path"]
    assert nodes["rack.display-1"]["label"] == "42"
    assert nodes["rack.display-2"]["label"] == "READY"
    assert nodes["rack.display-mark-0"]["NodeParams"]["path"]
    assert [float(v).hex() for v in nodes["rack"]["metadata"]["projectedPart"]["equipment"]["displays"][3]["values"]] == [v.hex() for v in values]
    next_part = replace(part, equipment=replace(config, bay_depth=.19, module_scale=(.75, 1.2)))
    moved = ProjectScene([next_part], replace(camera, mode="perspective"), document=doc)
    assert nodes.keys() == by_id(moved).keys()
    assert nodes["rack.bay-0"]["NodeParams"] != by_id(moved)["rack.bay-0"]["NodeParams"]
    Save(moved, tmp_path / "recess.json")
    assert Open(tmp_path / "recess.json") == moved
    namespace = {}
    exec(Code(moved), namespace)
    assert namespace["diagram"] == moved
    with pytest.raises(ValueError, match="InstrumentParams"):
        ProjectScene([replace(part, equipment=replace(config, displays=config.displays * 2))])


def test_projected_junction_preserves_branch_and_merge_identities():
    from diagramengine import ProjectedRoute

    left = SpatialPart("left", kind="junction", position=(0, 0, 0))
    split = SpatialPart("split", kind="junction", position=(0, 60, 0))
    merge = SpatialPart("merge", kind="junction", position=(0, 120, 0))
    camera = ProjectionParams(azimuth=0, elevation=0)
    routes = [
        ProjectedRoute("in", "left", "split", ((0, 0, 0), (0, 60, 0))),
        ProjectedRoute("upper", "split", "merge", ((0, 60, 0), (0, 90, 30), (0, 120, 0))),
        ProjectedRoute("lower", "split", "merge", ((0, 60, 0), (0, 90, -30), (0, 120, 0))),
    ]
    projected = ProjectScene([left, split, merge], camera, routes=routes)
    doc = Diagram(projected["nodes"], projected["edges"])
    result = ProjectScene([left, replace(split, position=(0, 65, 4)), merge], camera, document=doc)
    assert result["edges"] == doc["edges"]
    nodes = {n["id"]: n for n in result["nodes"]}
    assert nodes["split"]["NodeParams"]["x"] == 47
    assert nodes["in.segment-0-0"]["NodeParams"]["width"] == 65
    assert nodes["upper.segment-0-0"]["NodeParams"]["x"] == 65
    assert nodes["lower.segment-0-0"]["NodeParams"]["x"] == 65
    assert nodes["lower.segment-0-0"]["label"] == ""


def test_surface_route_crosses_shared_seam_and_tracks_rotation():
    from diagramengine import ProjectedRoute, SurfaceWaypoint

    rack = SpatialPart("rack")
    points = (
        SurfaceWaypoint("rack", "front", (.3, .2)),
        SurfaceWaypoint("rack", "front", (.3, 1)),
        SurfaceWaypoint("rack", "top", (1, .3)),
        SurfaceWaypoint("rack", "top", (.4, .3)),
    )
    route = ProjectedRoute("feed", "rack.front", "rack.top", surface_points=points)
    first = ProjectScene([rack], routes=[route])
    doc = Diagram(first["nodes"], first["edges"])
    moved = ProjectScene([replace(rack, rotation=(0, 0, 15))], document=doc)
    nodes = {n["id"]: n for n in moved["nodes"]}
    assert "feed.segment-0-0" in nodes and "feed.segment-2-0" in nodes
    assert not any(k.startswith("feed.segment-1-") for k in nodes)
    assert moved["edges"] == doc["edges"]
    assert nodes["feed.segment-2-0"]["NodeParams"] != next(
        n["NodeParams"] for n in doc["nodes"] if n["id"] == "feed.segment-2-0"
    )
    with pytest.raises(ValueError, match="coincident seam"):
        ProjectScene([rack], routes=[replace(route, surface_points=(
            *points[:2], replace(points[2], uv=(1, .4)), points[3],
        ))])


def test_circuit_motif_has_editable_parts_and_tracks_host_face():
    from diagramengine import CircuitParams

    motif = CircuitParams("board", "top", (.13, .13, .7, .7), branches=6)
    rack = SpatialPart("rack", circuits=(motif,))
    first = ProjectScene([rack])
    doc = Diagram(first["nodes"], first["edges"])
    result = ProjectScene([replace(rack, rotation=(0, 0, 25))], document=doc)
    index = lambda d: {n["id"]: n for n in d["nodes"]}
    old, moved = index(doc), index(result)
    assert moved.keys() == old.keys()
    assert len([key for key in moved if key.startswith("rack.board.")]) == 19
    assert moved["rack.board.via-5"]["NodeParams"]["path"] != old["rack.board.via-5"]["NodeParams"]["path"]
    assert result["edges"] == []
    with pytest.raises(ValueError, match="CircuitParams"):
        ProjectScene([replace(rack, circuits=(replace(motif, branches=9),))])


def test_directional_light_changes_faces_and_respects_native_fill():
    from diagramengine import NodeStyleParams, ProjectionLightParams

    rack = SpatialPart("rack", material="#C08060")
    camera = ProjectionParams(lighting=ProjectionLightParams((1, 0, 0), .25, .75))
    scene = ProjectScene([rack], camera)
    doc = Diagram(scene["nodes"], scene["edges"])
    lookup = lambda d: {n["id"]: n for n in d["nodes"]}
    first = lookup(doc)
    assert first["rack.front"]["NodeStyleParams"]["fill"] == "#c08060"
    assert first["rack.top"]["NodeStyleParams"]["fill"] == "#302018"
    authored = NodeStyleParams(**{**first["rack.front"]["NodeStyleParams"], "fill": "#FEA033"})
    edited = Update(doc, target="rack.front", NodeStyleParams=authored)
    opposite = replace(camera, lighting=ProjectionLightParams((0, 0, 1), .25, .75))
    new = lookup(ProjectScene([rack], opposite, document=edited))
    assert new["rack.front"]["NodeStyleParams"]["fill"] == "#FEA033"
    assert new["rack.top"]["NodeStyleParams"]["fill"] == "#c08060"
    assert new["rack.top"]["NodeParams"] == first["rack.top"]["NodeParams"]
    with pytest.raises(ValueError, match="ProjectionLightParams"):
        ProjectScene([rack], replace(camera, lighting=ProjectionLightParams((0, 0, 0))))


def test_emitters_illuminate_nearby_facing_surfaces_only():
    from diagramengine import ProjectionEmitterParams, ProjectionLightParams

    near = SpatialPart("near", size=(20, 80, 80), material="#201020")
    far = replace(near, id="far", position=(0, 300, 0))
    camera = ProjectionParams(lighting=ProjectionLightParams(ambient=.5, diffuse=0))
    first = ProjectScene([near, far], camera)
    doc = Diagram(first["nodes"], first["edges"])
    lamp = ProjectionEmitterParams((40, 40, 40), 80, "#FF4500")
    lit = ProjectScene([near, far], replace(camera, lighting=replace(camera.lighting, emitters=(lamp,))), document=doc)
    fills = lambda d: {n["id"]: n["NodeStyleParams"]["fill"] for n in d["nodes"]}
    assert fills(lit)["near.front"] != fills(doc)["near.front"]
    assert fills(lit)["near.back"] == fills(doc)["near.back"]
    assert fills(lit)["far.front"] == fills(doc)["far.front"]
    assert lit["metadata"]["projectionCamera"]["lighting"]["emitters"][0]["position"] == [40, 40, 40]


def test_material_reflection_and_cast_shadow_survive_retained_update():
    from diagramengine import NodeStyleParams, ProjectionLightParams, ProjectionMaterialParams, ProjectionShadowParams

    part = SpatialPart("rack", position=(0, 0, 10), finish=ProjectionMaterialParams(reflection=.6))
    camera = ProjectionParams(lighting=ProjectionLightParams(
        (1, .25, 1), shadow=ProjectionShadowParams(layer=-10)))
    scene = ProjectScene([part], camera)
    doc = Diagram(scene["nodes"], scene["edges"])
    index = lambda d: {n["id"]: n for n in d["nodes"]}
    before = index(doc)
    face = before["rack.front"]
    assert face["NodeStyleParams"]["fill_middle"] and face["NodeStyleParams"]["stroke_end"]
    shadow = before["rack.cast-shadow"]
    assert shadow["NodeParams"]["z_index"] == -10
    assert shadow["metadata"]["projectedShadow"] == "rack"
    style = NodeStyleParams(**{**face["NodeStyleParams"], "fill_middle": "#B44020"})
    edited = Update(doc, target=face["id"], NodeStyleParams=style)
    revised = replace(camera, lighting=replace(camera.lighting, direction=(-.6, .25, 1)))
    next_doc = ProjectScene([part], revised, document=edited)
    after = index(next_doc)
    assert after.keys() == before.keys()
    assert after[face["id"]]["NodeStyleParams"]["fill_middle"] == "#B44020"
    assert after["rack.top"]["NodeStyleParams"]["fill_middle"] != before["rack.top"]["NodeStyleParams"]["fill_middle"]
    assert after[shadow["id"]]["NodeParams"] != shadow["NodeParams"]
    retired = ProjectScene([part], replace(revised, lighting=replace(revised.lighting, shadow=None)), document=next_doc)
    assert shadow["id"] not in index(retired)


def test_polar_layout_labels_and_exact_readings_round_trip(tmp_path):
    from diagramengine import NodeParams, PolarPlacement, PolarReadingParams, PolarScaleParams, RadialInstrument

    input_node = Node("indicator", "LOCK", NodeParams=NodeParams(width=80, height=30))
    controls = [PolarPlacement(input_node, .5, 0, tangent=True)]
    instrument = RadialInstrument("readout", 10, 20, diameter=400, rings=0,
        placements=controls, scales=[PolarScaleParams("dial", .9, divisions=16, major_every=4,
            labels=("A", "B", "C", "D"), arc_caption="OK")], readings=[
            PolarReadingParams("zero", -0.0, .7),
            PolarReadingParams("sample", 1.0000000000000002, .6, domain=(0, 2)),
        ])
    doc = Diagram(instrument["nodes"], [])
    index = {n["id"]: n for n in doc["nodes"]}
    assert index["indicator"]["NodeParams"]["x"] == 270
    assert index["indicator"]["NodeParams"]["y"] == 205
    assert input_node["NodeParams"]["x"] is None
    assert index["readout.polar.dial.arc"]["NodeParams"]["path"].count(" C ") == 4
    assert index["readout.polar.dial.glyph-0"]["label"] == "O"
    assert index["readout.polar.dial.label-4"]["NodeStyleParams"]["label_angle"] == 0
    assert index["readout.polar.zero.value"]["NodeStyleParams"]["opacity"] == 0
    target = tmp_path / "hud.json"
    Save(doc, target)
    reopened = Open(target)
    scope = {}
    exec(Code(reopened), scope)
    for result in (reopened, scope["diagram"]):
        readings = {n["id"]: n["metadata"]["value"] for n in result["nodes"] if "value" in n["metadata"]}
        assert readings["readout.polar.zero.value"].hex() == (-0.).hex()
        assert readings["readout.polar.sample.value"].hex() == (1.0000000000000002).hex()


def test_part_local_emitter_follows_parent_without_changing_local_source():
    from diagramengine import ProjectionEmitterParams, ProjectionLightParams

    root = SpatialPart("platform", kind="group")
    rack = SpatialPart("rack", parent=root.id, size=(20, 80, 80), material="#203040")
    other = SpatialPart("remote", position=(0, 270, 0), size=rack.size, material=rack.material)
    light = ProjectionEmitterParams((44, 40, 40), 90, "#73B3FF", .8, root.id)
    camera = ProjectionParams(lighting=ProjectionLightParams(ambient=.5, diffuse=0, emitters=(light,)))
    first = ProjectScene([root, rack, other], camera)
    doc = Diagram(first["nodes"], first["edges"])
    result = ProjectScene([replace(root, position=(0, 230, 0)), rack, other], camera, document=doc)
    lookup = lambda d, id: next(n for n in d["nodes"] if n["id"] == id)
    assert lookup(doc, "rack.front")["NodeStyleParams"]["fill"] == lookup(result, "rack.front")["NodeStyleParams"]["fill"]
    assert lookup(doc, "remote.front")["NodeStyleParams"]["fill"] != lookup(result, "remote.front")["NodeStyleParams"]["fill"]
    assert result["metadata"]["projectionCamera"]["lighting"]["emitters"][0]["position"] == [44, 40, 40]
    with pytest.raises(ValueError, match="Unknown or cyclic"):
        ProjectScene([rack, other], camera)


def test_occluded_glowing_route_keeps_color_progression():
    from diagramengine import ProjectedRoute

    rack = SpatialPart("rack", size=(100, 100, 100))
    camera = ProjectionParams(azimuth=0, elevation=0)
    route = ProjectedRoute("wire", "rack.front", "rack.back",
                           ((-10, -50, 50), (-10, 150, 50)),
                           color="#000000", end_color="#FFFFFF", glow=6)
    scene = ProjectScene([rack], camera, routes=[route])
    doc = Diagram(scene["nodes"], scene["edges"])
    spans = [n for n in doc["nodes"] if n["metadata"].get("projectedRouteSegment") == "wire"]
    assert [n["metadata"]["interval"] for n in spans] == [[0, .25], [.75, 1]]
    assert spans[0]["NodeStyleParams"]["stroke_end"] == "#404040"
    assert spans[1]["NodeStyleParams"]["border_color"] == "#bfbfbf"
    assert spans[1]["NodeStyleParams"]["glow_radius"] == 6
    updated = ProjectScene([rack], camera, document=doc, routes=[replace(route, glow=9)])
    assert next(n for n in updated["nodes"] if n["id"] == spans[0]["id"])["NodeStyleParams"]["glow_radius"] == 9


@pytest.mark.parametrize("mode", ["isometric", "perspective"])
@pytest.mark.parametrize("rotation", [(27, 0, 0), (0, 32, 0), (0, 0, -41), (24, -17, 66)])
def test_nested_local_axes_match_world_projection(rotation, mode):
    from math import cos, radians, sin

    camera = ProjectionParams(mode=mode, azimuth=0, elevation=25, origin=(350, 280))
    parent = SpatialPart("platform", position=(12, 25, 40), kind="group", rotation=rotation)
    child = SpatialPart("enclosure", parent=parent.id, position=(15, 10, 8),
                        size=(50, 72, 96), rotation=(0, 0, 14))
    other = SpatialPart("other", position=(30, 240, 20), size=(46, 80, 51))

    def index(parts):
        return {n["id"]: n for n in ProjectScene(parts, camera)["nodes"]}

    def world_vertices(nodes, key):
        g = nodes[key]["NodeParams"]
        ancestor = g["parent"]
        x, y = g["x"], g["y"]
        while ancestor:
            p = nodes[ancestor]["NodeParams"]
            x, y = x + p["x"], y + p["y"]
            ancestor = p["parent"]
        return [(x + u * g["width"], y + v * g["height"]) for u, v in g["vertices"]]

    before = index([replace(parent, rotation=(0, 0, 0)), child, other])
    after = index([parent, child, other])
    # Independent axis matrices and the fixed camera's analytic projection.
    ax, ay, az = map(radians, rotation)
    phi = radians(14)
    expected = []
    for x, y in ((0, 0), (50, 0), (50, 72), (0, 72)):
        x, y, z = (15 + x * cos(phi) - y * sin(phi), 10 + x * sin(phi) + y * cos(phi), 104)
        y, z = y * cos(ax) - z * sin(ax), y * sin(ax) + z * cos(ax)
        x, z = x * cos(ay) + z * sin(ay), z * cos(ay) - x * sin(ay)
        x, y = x * cos(az) - y * sin(az) + 12, x * sin(az) + y * cos(az) + 25
        z += 40
        depth = x * cos(radians(25)) + z * sin(radians(25))
        perspective = camera.distance / (camera.distance - depth) if mode == "perspective" else 1
        expected.append((350 + y * perspective,
                         280 + (x * sin(radians(25)) - z * cos(radians(25))) * perspective))
    actual = world_vertices(after, "enclosure.top")
    for got, want in zip(actual, expected, strict=True):
        assert got == pytest.approx(want, abs=1e-8)
    assert actual != world_vertices(before, "enclosure.top")
    assert world_vertices(before, "other.top") == world_vertices(after, "other.top")


def test_local_rotation_reclips_nested_equipment_and_retains_attachments(tmp_path):
    from diagramengine import CircuitParams, EdgeParams, EquipmentParams, InstrumentParams, Port
    from diagramengine import ProjectedRoute, SurfaceWaypoint

    reading = 1.0000000000000002
    deck = SpatialPart("deck", kind="group")
    enclosure = SpatialPart("enclosure", parent="deck", size=(42, 70, 98),
        attachments=(
            SurfaceParams("vent", "right", (.1, .1, .7, .7), path="M 0 0 L 1 1"),
            SurfaceParams("legend", "front", (.15, .1, .7, .28), label="CONTROL"),
        ),
        equipment=EquipmentParams(bays=3, displays=(InstrumentParams(1, "gauge", (reading,), (0, 2)),)),
        circuits=(CircuitParams("board", "top", (.1, .1, .8, .8), branches=3),))
    shield = SpatialPart("shield", position=(79, 20, 29), size=(12, 35, 36))
    camera = ProjectionParams(azimuth=25, elevation=23, occlusion="opaque")
    cable = ProjectedRoute("surface", "enclosure.front", "enclosure.top", surface_points=(
        SurfaceWaypoint("enclosure", "front", (.3, .25)),
        SurfaceWaypoint("enclosure", "front", (.3, 1)),
        SurfaceWaypoint("enclosure", "top", (1, .3)),
        SurfaceWaypoint("enclosure", "top", (.45, .3)),
    ))
    remote = SpatialPart("remote", kind="junction", position=(0, 210, 60))
    dock = SpatialPart("dock", kind="junction", parent="deck", position=(46, 60, 60))
    trunk = ProjectedRoute("trunk", "dock", "remote", ((46, 60, 60), (0, 210, 60)))
    initial = ProjectScene([deck, enclosure, shield, dock, remote], camera, routes=[cable, trunk])
    doc = Diagram([*initial["nodes"], Node("sink")], initial["edges"])
    doc = Update(doc, target="enclosure.front", ports=[Port("signal")])
    doc = Update(doc, edges=[Edge("port-wire", "enclosure.front", "sink",
                                  EdgeParams=EdgeParams(source_port="signal"))])
    doc = Update(doc, target="enclosure.legend", label="Operator edit")

    after = ProjectScene([replace(deck, rotation=(13, -15, 28)), enclosure,
                          replace(shield, rotation=(0, 0, 145)), dock, remote], camera, document=doc)
    index = lambda d: {n["id"]: n for n in d["nodes"]}
    old, moved = index(doc), index(after)
    for key in ("enclosure.vent", "enclosure.legend", "enclosure.display-mark-0", "enclosure.board.via-0"):
        assert old[key]["NodeParams"] != moved[key]["NodeParams"]
    assert moved["enclosure.legend"]["label"] == "Operator edit"
    assert moved["enclosure.front"]["ports"] == old["enclosure.front"]["ports"]
    assert moved["enclosure"]["metadata"]["projectedPart"]["equipment"]["displays"][0]["values"] == [reading]
    assert moved["shield.front"]["NodeStyleParams"]["opacity"] != old["shield.front"]["NodeStyleParams"]["opacity"]
    assert moved["enclosure.front"]["NodeParams"]["clip_path"] != old["enclosure.front"]["NodeParams"]["clip_path"]
    assert moved["enclosure.front"]["NodeParams"]["z_index"] != old["enclosure.front"]["NodeParams"]["z_index"]
    assert {e["id"]: e for e in after["edges"]} == {e["id"]: e for e in doc["edges"]}
    for route in ("surface", "trunk"):
        segments = lambda nodes: [n["NodeParams"] for n in nodes.values()
                                  if n["metadata"].get("projectedRouteSegment") == route]
        assert segments(old) and segments(moved) and segments(old) != segments(moved)

    path = tmp_path / "rotated.json"
    Save(after, path)
    assert Open(path) == after
    scope = {}
    exec(Code(after), scope)
    assert scope["diagram"] == after


def test_surface_ports_follow_world_coordinates_and_export_connection_sites(tmp_path):
    from math import cos, radians, sin
    from zipfile import ZipFile
    from xml.etree import ElementTree as ET

    from diagramengine import Export, ProjectedRoute, SurfacePort

    parent = SpatialPart("bank", kind="group", position=(0, 40, 20), rotation=(0, 0, 90))
    bank = SpatialPart("rack", parent="bank", size=(60, 80, 40),
                       surface_ports=(SurfacePort("out", "top", (.25, .75)),))
    sink = SpatialPart("sink", position=(0, 250, 80), size=(40, 40, 60),
                       surface_ports=(SurfacePort("in", "top", (.5, .5)),))
    wire = ProjectedRoute("wire", "rack.out", "sink.in", ((0, 170, 160),))
    camera = ProjectionParams(azimuth=0, elevation=25)
    scene = ProjectScene([parent, bank, sink], camera, routes=[wire])
    doc = Diagram(scene["nodes"], scene["edges"])
    assert doc["edges"][0]["EdgeParams"]["source_port"] == "surface"
    assert doc["edges"][0]["EdgeParams"]["target_port"] == "surface"

    def center(document, id):
        nodes = {n["id"]: n["NodeParams"] for n in document["nodes"]}
        site = nodes[id]
        x, y = site["x"], site["y"] + 15
        ancestor = site["parent"]
        while ancestor is not None:
            node = nodes[ancestor]
            x, y, ancestor = x + node["x"], y + node["y"], node["parent"]
        return (x, y)

    # Top UV (.25,.75) is (15,60,40) locally and (-60,55,60) in world space.
    elevation = radians(25)
    x, y = center(doc, "rack.out")
    assert (x, y) == pytest.approx((55, -60 * sin(elevation) - 60 * cos(elevation)))

    rotated = replace(parent, rotation=(0, 0, 180))
    changed = replace(camera, mode="perspective", origin=(300, 240))
    result = ProjectScene([rotated, bank, sink], changed, document=doc)
    assert result["edges"] == doc["edges"]
    assert center(result, "rack.out") != center(doc, "rack.out")
    nodes = {n["id"]: n for n in result["nodes"]}
    segment = nodes["wire.segment-0-0"]["NodeParams"]
    assert nodes["wire.segment-0-0"]["metadata"]["interval"][0] == 0
    _, u, v, *_ = segment["path"].split()
    assert (segment["x"] + float(u)*segment["width"], segment["y"] + float(v)*segment["height"]) == pytest.approx(center(result, "rack.out"))

    Save(result, tmp_path / "wire.json")
    assert Open(tmp_path / "wire.json") == result
    scope = {}
    exec(Code(result), scope)
    assert scope["diagram"] == result
    path = tmp_path / "wire.pptx"
    Export(result, path)
    with ZipFile(path) as archive:
        slide = ET.fromstring(archive.read("ppt/slides/slide1.xml"))
    ns = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main",
          "p": "http://schemas.openxmlformats.org/presentationml/2006/main"}
    shapes = {sp.find("p:nvSpPr/p:cNvPr", ns).get("id"): sp for sp in slide.findall(".//p:sp", ns)}
    for attachment in ("stCxn", "endCxn"):
        site = slide.find(".//a:" + attachment, ns)
        assert site.get("idx") == "1"
        geometry = shapes[site.get("id")].find("p:spPr/a:custGeom", ns)
        guides = {g.get("name"): g.get("fmla") for g in geometry.findall("a:gdLst/a:gd", ns)}
        assert guides["cx1"] == "*/ w 0 100000"
        assert guides["cy1"] == "*/ h 50000 100000"

    with pytest.raises(ValueError, match="Invalid or duplicate SurfacePort"):
        ProjectScene([parent, replace(bank, surface_ports=(SurfacePort("front", "top", (.5, .5)),))])


def test_opaque_depth_filter_handles_crossing_geometry_and_thin_cable():
    from diagramengine import ProjectedRoute

    camera = ProjectionParams(azimuth=0, elevation=0, occlusion="opaque")
    rear = SpatialPart("rear", size=(4, 160, 80))
    a = SpatialPart("brace-a", position=(20, 29, 17), size=(16, 100, 8), rotation=(31, 0, 0))
    b = SpatialPart("brace-b", position=(30, 29, 59), size=(16, 100, 8), rotation=(-31, 0, 0))
    ports = [SpatialPart("from", kind="junction", position=(11, -15, 38)),
             SpatialPart("to", kind="junction", position=(11, 170, 38))]
    cable = ProjectedRoute("line", "from", "to", ((11, -15, 38), (11, 170, 38)))
    out = ProjectScene([rear, a, b, *ports], camera, routes=[cable])
    nodes = {n["id"]: n for n in out["nodes"]}
    assert nodes["rear.front"]["NodeParams"]["clip_path"]
    intervals = [n["metadata"]["interval"] for n in out["nodes"]
                 if n["metadata"].get("projectedRouteSegment") == "line"]
    assert len(intervals) >= 2
    assert intervals[0][0] == 0 and intervals[-1][-1] == 1
    assert sum(end - start for start, end in intervals) < 1
