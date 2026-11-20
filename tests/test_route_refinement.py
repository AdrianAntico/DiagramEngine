"""Detached native routing and caption workflows against the installed package."""

from copy import deepcopy
from math import copysign

import pytest

from diagramengine import (
    Diagram, Discover, Edge, EdgeParams, EdgeStyleParams, EditorParams, Node,
    NodeParams, Open, Port, ReviewRoutes, Save, SeparateCaptions, Update,
)


def prepared_diagram():
    positions = [(0, 200), (600, 200), (300, 0), (300, 480)]
    nodes = [
        Node(identity, label, NodeParams=NodeParams(x=x, y=y, width=120, height=80),
             ports=[Port(port, side=side, direction=direction)])
        for identity, label, (x, y), port, side, direction in zip(
            (1, "1", "top", "bottom"), ("Prepare", "Verify", "Observe", "Record"), positions,
            ("send", "receive", "down", "up"), ("right", "left", "bottom", "top"),
            ("output", "input", "output", "input"),
        )
    ]
    edges = [
        Edge(1, 1, "1", "Prepared sample payload",
             EdgeParams=EdgeParams(routing="orthogonal", source_port="send", target_port="receive"),
             metadata={"signed": -0.0, "ulp": 1.0000000000000002}),
        Edge("1", "top", "bottom", EdgeStyleParams=EdgeStyleParams(width=8),
             EdgeParams=EdgeParams(routing="orthogonal", source_port="down", target_port="up")),
    ]
    return Diagram(nodes, edges, id="route-refinement", metadata={"author": ["review", 1, "1"]})


def test_pinned_route_clears_its_contoured_departure_without_ignoring_other_obstacles():
    origin = Node(1, "", NodeParams=NodeParams(x=0, y=0, width=100, height=100, shape="ellipse"),
                  ports=[Port("send", side="right", offset=.85, direction="output")])
    destination = Node("1", "", NodeParams=NodeParams(x=280, y=130, width=100, height=100),
                       ports=[Port("receive", side="left", offset=.5, direction="input")])
    edge = Edge("edited", 1, "1", EdgeParams=EdgeParams(routing="orthogonal",
                source_port="send", target_port="receive", waypoints=[(116, 85), (116, 180)]))
    free = Diagram([origin, destination], [edge])
    reviewed = ReviewRoutes(free)["routes"][0]
    assert reviewed["collisions"] == 0
    assert reviewed["path"].startswith("M 85.")
    assert "L 116,85 L 116,180" in reviewed["path"]

    blocker = Node("unrelated", "", NodeParams=NodeParams(x=110, y=76, width=40, height=40))
    assert ReviewRoutes(Diagram([origin, destination, blocker], [edge]))["routes"][0]["collisions"] > 0


def test_native_review_then_repair_preserves_unrelated_records(tmp_path):
    original = prepared_diagram()
    untouched = deepcopy(original)
    baseline = ReviewRoutes(original)
    assert [route["id"] for route in baseline["routes"]] == [1, "1"]
    assert baseline["coverage"] == {"total": 2, "orthogonal": 2, "reviewed": 2,
                                    "unassessed": 0, "complete": True}
    assert baseline["captions"]["footprints"] == "estimated"
    assert baseline["captions"]["problems"] == [
        {"id": 1, "nodes": [], "captions": [], "connections": ["1"]},
    ]
    assert baseline["intersections"]["pairs"] == [{"ids": [1, "1"], "points": [{"x": 360, "y": 240}]}]
    result = SeparateCaptions(original, ids=[1])
    assert (result["moved"], result["remaining"], result["routeReviewComplete"]) == (1, 0, True)
    after = ReviewRoutes(result["document"])
    assert not after["captions"]["problems"]
    assert after["intersections"] == baseline["intersections"]
    assert after["routes"] == baseline["routes"]
    restored = deepcopy(result["document"])
    for field in ("label_offset_x", "label_offset_y"):
        restored["edges"][0]["EdgeParams"][field] = untouched["edges"][0]["EdgeParams"][field]
    assert restored == original == untouched
    assert copysign(1, restored["edges"][0]["metadata"]["signed"]) == -1
    assert restored["edges"][0]["metadata"]["ulp"] == 1.0000000000000002
    path = tmp_path / "reviewed.diagram.json"
    Save(result["document"], path)
    assert Open(path) == result["document"]
    assert SeparateCaptions(path, ids=(1,))["moved"] == 0
    assert {"ReviewRoutes", "SeparateCaptions"} <= Discover().keys()


def test_unassessed_routes_and_protected_captions_refuse():
    original = prepared_diagram()
    unassessed = Update(original, target="1", kind="edge",
                        EdgeParams=EdgeParams(source_port="down", target_port="up"))
    assert ReviewRoutes(unassessed)["coverage"] == {"total": 2, "orthogonal": 1, "reviewed": 1,
                                                    "unassessed": 1, "complete": True}
    protected = Update(original, metadata={"diagramStudioLayers": [
        {"id": "base", "name": "Base", "visible": True, "locked": True},
    ]})
    assert ReviewRoutes(protected)["captions"]["problems"]
    with pytest.raises(ValueError, match="Show and unlock"):
        SeparateCaptions(protected, [1])
    with pytest.raises(ValueError, match="read-only"):
        SeparateCaptions(Update(original, EditorParams=EditorParams(editable=False)), [1])
    for ids in ([], [1, 1], ["missing"], ["1"], [[1]], True):
        with pytest.raises(ValueError, match="distinct known connection captions"):
            SeparateCaptions(original, ids)


def test_opt_in_caption_association_keeps_routes_and_untargeted_content(tmp_path):
    source = prepared_diagram()
    edge = source["edges"][0]
    offset = 95
    source = Update(source, target=1, kind="edge", EdgeParams=EdgeParams(
        **{**edge["EdgeParams"], "label_offset_x": -160, "label_offset_y": offset}))
    assert SeparateCaptions(source, [1])["moved"] == 0
    proposal = SeparateCaptions(source, [1], attach_to_route=True)
    assert (proposal["moved"], proposal["remaining"], proposal["routeReviewComplete"]) == (1, 0, True)
    document = proposal["document"]
    review = ReviewRoutes(document)
    assert review["routes"] == ReviewRoutes(source)["routes"]
    assert review["captions"]["problems"] == []
    assert abs(document["edges"][0]["EdgeParams"]["label_offset_y"]) < offset / 2
    restored = deepcopy(document)
    for field in ("label_offset_x", "label_offset_y"):
        restored["edges"][0]["EdgeParams"][field] = source["edges"][0]["EdgeParams"][field]
    assert restored == source
    path = tmp_path / "attached.diagram.json"
    Save(document, path)
    assert Open(path) == document
    assert SeparateCaptions(path, [1], attach_to_route=True)["moved"] == 0
    with pytest.raises(ValueError, match="true or false for attach_to_route"):
        SeparateCaptions(source, [1], attach_to_route=1)



def test_orthogonal_loop_routes_around_an_obstacle_and_counts_unrelated_crossings():
    loop=Node(1, "Retry owner", NodeParams=NodeParams(x=120, y=100, width=120, height=70))
    blocker=Node("1", "Other shape", NodeParams=NodeParams(x=165, y=190, width=70, height=40))
    above=Node("top", NodeParams=NodeParams(x=70, y=15, width=64, height=35),
               ports=[Port("down", side="bottom")])
    below=Node("bottom", NodeParams=NodeParams(x=70, y=240, width=64, height=35),
               ports=[Port("up", side="top")])
    edges=[Edge(1, 1, 1, EdgeParams=EdgeParams(routing="orthogonal")),
           Edge("1", "top", "bottom",
                EdgeParams=EdgeParams(routing="orthogonal", source_port="down", target_port="up"))]
    source=Diagram([loop, blocker, above, below], edges, id="loop-routing-obstacles")
    review=ReviewRoutes(source)
    assert review["routes"][0]["collisions"] == 0
    assert ",72" in review["routes"][0]["path"]
    assert review["intersections"]["pairs"] == [
        {"ids": [1, "1"], "points": [{"x": 102, "y": 72}, {"x": 102, "y": 135}]},
    ]
    assert review["captions"]["routesAssessed"] == 0
