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
