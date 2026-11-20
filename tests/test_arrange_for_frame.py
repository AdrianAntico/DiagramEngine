import math

import pytest
from diagramengine import ArrangeForFrame, Diagram, Discover, Edge, EdgeParams, LayoutParams, Node, NodeParams, NodeStyleParams, Open, Port, ReviewRoutes, Save


def test_native_frame_api_preserves_typed_content_and_reflows_for_readable_text(tmp_path):
    source = Diagram(
        [
            Node("input", "Inputs", NodeParams=NodeParams(x=0, y=0, shape="group", width=220, height=118)),
            Node("review", "Review", NodeParams=NodeParams(x=0, y=134, shape="group", width=220, height=118)),
            Node(1, "Monitoring payload verification and retention",
                 NodeParams=NodeParams(parent="input", x=24, y=55, width=124, height=38)),
            Node("1", "Review", NodeParams=NodeParams(parent="review", x=24, y=55, width=124, height=38)),
        ],
        [Edge("transition", 1, "1", EdgeParams=EdgeParams(routing="orthogonal"))],
        id="readable-group-reflow", metadata={"zero": -0.0, "ulp": math.nextafter(1.0, 2.0)},
    )
    path = tmp_path / "original.json"
    Save(source, path)
    proposal = ArrangeForFrame(source, width=1000, height=850, reflow=True, minimum_font_size=26)
    assert source == Open(path)
    assert proposal["metadata"] == source["metadata"]
    assert math.copysign(1, proposal["metadata"]["zero"]) == -1
    assert [node["id"] for node in proposal["nodes"]] == ["input", "review", 1, "1"]
    assert [(e["id"], e["source"], e["target"]) for e in proposal["edges"]] == [("transition", 1, "1")]
    group, focus = proposal["nodes"][0]["NodeParams"], proposal["nodes"][2]["NodeParams"]
    assert focus["height"] > source["nodes"][2]["NodeParams"]["height"]
    assert focus["y"] + focus["height"] < group["height"]
    assert "minimum_font_size" in Discover("ArrangeForFrame")["ArrangeForFrame"]
    with pytest.raises(ValueError, match="explicit content reflow"):
        ArrangeForFrame(source, minimum_font_size=26)


def test_native_frame_packs_independent_panels():
    source = Diagram([Node(str(i), f"Panel {i}", NodeParams=NodeParams(x=i * 500, y=20)) for i in range(5)])
    packed = ArrangeForFrame(source, width=800, height=800)
    assert [node["id"] for node in packed["nodes"]] == [str(i) for i in range(5)]
    assert len({node["NodeParams"]["y"] for node in packed["nodes"]}) > 1
    assert packed["edges"] == []


def test_protected_connected_frame_keeps_authored_ports_and_sizes(tmp_path):
    source = Diagram([
        Node(1, "Source", NodeParams=NodeParams(x=20, y=20, width=138, height=80),
             ports=[Port("published", side="right", offset=.3, direction="output")]),
        Node("1", "Store", NodeParams=NodeParams(x=400, y=20, width=138, height=80)),
        Node("audit", "Audit", NodeParams=NodeParams(x=800, y=20, width=138, height=80)),
    ], [
        Edge("store", 1, "1", EdgeParams=EdgeParams(routing="orthogonal", source_port="published")),
        Edge("review", "1", "audit", EdgeParams=EdgeParams(routing="orthogonal")),
    ], id="connected-protected-frame", metadata={"zero": -0.0})
    original = tmp_path / "original.diagram.json"
    Save(source, original)
    proposal = ArrangeForFrame(source, width=900, height=600)
    assert source == Open(original)
    assert math.copysign(1, proposal["metadata"]["zero"]) == -1
    assert [node["ports"] for node in proposal["nodes"]] == [node["ports"] for node in source["nodes"]]
    assert [(node["id"], node["NodeParams"]["width"], node["NodeParams"]["height"]) for node in proposal["nodes"]] == [
        (1, 138, 80), ("1", 138, 80), ("audit", 138, 80),
    ]
    assert [(edge["source"], edge["target"], edge["EdgeParams"]["source_port"]) for edge in proposal["edges"]] == [
        (1, "1", "published"), ("1", "audit", None),
    ]
    assert all(route["collisions"] == 0 for route in ReviewRoutes(proposal)["routes"])
    result = tmp_path / "protected.diagram.json"
    Save(proposal, result)
    assert Open(result) == proposal



def test_reflow_compares_editable_routes_at_similar_fitted_scale():
    labels = ["Load", "Check", "Configure", "Link", "Build", "Prepare", "Commit", "Publish"]
    links = [(0, 3), (0, 4), (1, 2), (1, 3), (2, 5), (3, 5), (3, 6), (4, 6), (5, 7), (6, 7)]
    source = Diagram(
        [Node(i, label, NodeParams=NodeParams(width=170, height=70),
              NodeStyleParams=NodeStyleParams(font_size=18)) for i, label in enumerate(labels)],
        [Edge(str(i), a, b, EdgeParams=EdgeParams(routing="orthogonal")) for i, (a, b) in enumerate(links)],
        LayoutParams=LayoutParams(algorithm="elk-layered", direction="LR", gap=30, rank_gap=84, snap=False),
    )

    wide = ArrangeForFrame(source, width=1400, height=650, reflow=True)
    view = ReviewRoutes(wide)
    assert view["intersections"]["complete"] and view["overlaps"]["complete"]
    assert not view["intersections"]["pairs"] and not view["overlaps"]["pairs"]
    assert all(route["collisions"] == 0 for route in view["routes"])
    assert wide["LayoutParams"] == source["LayoutParams"]
    assert [(e["id"], e["source"], e["target"]) for e in wide["edges"]] == [
        (e["id"], e["source"], e["target"]) for e in source["edges"]
    ]
    for before, after in zip(source["nodes"], wide["nodes"]):
        assert (before["id"], before["label"], before["NodeStyleParams"]) == (
            after["id"], after["label"], after["NodeStyleParams"]
        )
        assert after["NodeParams"]["width"] == 170 and after["NodeParams"]["height"] == 70
    assert any(node["ports"] for node in wide["nodes"])
    assert any(edge["EdgeParams"]["waypoints"] for edge in wide["edges"])

    narrow = ArrangeForFrame(source, width=750, height=800, reflow=True)
    assert not any(node["ports"] for node in narrow["nodes"])
    assert not any(node["ports"] for node in source["nodes"])
