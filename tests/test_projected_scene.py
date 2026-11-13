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
