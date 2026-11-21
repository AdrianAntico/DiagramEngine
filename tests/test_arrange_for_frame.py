import math

import pytest
from diagramengine import ArrangeForFrame, Diagram, Discover, Edge, EdgeParams, EdgeStyleParams, LayoutParams, Node, NodeParams, NodeStyleParams, Open, Port, ReviewRoutes, Save, ThemeParams, Update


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


def test_typography_reflow_keeps_labelled_components_in_their_own_lanes(tmp_path):
    nodes, edges = [], []
    for lane in range(9):
        a, b, c = lane, str(lane), f"published-{lane}"
        for identity, role in ((a, "Prepared observations"), (b, "Check metadata"), (c, "Publish report")):
            nodes.append(Node(identity, f"{role}\nReview team {lane}", NodeParams=NodeParams(width=235, height=92),
                              metadata={"zero": -0.0, "ulp": math.nextafter(1.0, 2.0)}))
        edges.extend([
            Edge(f"inspect-{lane}", a, b, "validates", EdgeParams=EdgeParams(routing="orthogonal")),
            Edge(f"deliver-{lane}", b, c, "released", EdgeParams=EdgeParams(
                routing="orthogonal", direction="bidirectional" if lane == 2 else "directed")),
        ])
    source = Diagram(nodes, edges, LayoutParams=LayoutParams(algorithm="elk-layered", gap=38, rank_gap=92))
    saved = tmp_path / "source.diagram.json"
    Save(source, saved)

    draft = ArrangeForFrame(source, 1440, 900, reflow=True, minimum_font_size=16)
    assert all(node["NodeParams"]["height"] < 92 for node in draft["nodes"])
    assert all(node["NodeStyleParams"]["font_size"] >= 16 for node in draft["nodes"])
    assert all(edge["EdgeStyleParams"]["font_size"] >= 16 for edge in draft["edges"])
    assert draft["LayoutParams"] == source["LayoutParams"]
    assert [(n["id"], n["label"], n["ports"], n["metadata"]) for n in draft["nodes"]] == [
        (n["id"], n["label"], n["ports"], n["metadata"]) for n in source["nodes"]
    ]
    assert all(math.copysign(1, n["metadata"]["zero"]) == -1 for n in draft["nodes"])
    fields = ("direction", "source_port", "target_port")
    assert [(e["id"], e["source"], e["target"], e["label"], tuple(e["EdgeParams"][f] for f in fields))
            for e in draft["edges"]] == [
        (e["id"], e["source"], e["target"], e["label"], tuple(e["EdgeParams"][f] for f in fields))
        for e in source["edges"]
    ]
    routes = ReviewRoutes(draft)
    assert routes["intersections"]["complete"] and not routes["intersections"]["pairs"]
    assert routes["overlaps"]["complete"] and not routes["overlaps"]["pairs"]
    assert routes["captions"]["complete"] and not routes["captions"]["problems"]
    assert source == Open(saved)

    pinned = Update(source, target=0, ports=[Port("published", side="right", offset=.5, direction="output")])
    anchored = ArrangeForFrame(pinned, 1440, 900, reflow=True, minimum_font_size=16)
    assert anchored["nodes"][0]["ports"] == pinned["nodes"][0]["ports"]
    assert all(node["NodeParams"]["height"] >= 92 for node in anchored["nodes"])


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



@pytest.mark.parametrize("mixed_shapes", [False, True], ids=["rectangular", "mixed"])
def test_reflow_compares_editable_routes_at_similar_fitted_scale(mixed_shapes):
    labels = ["Load", "Check", "Configure", "Link", "Build", "Prepare", "Commit", "Publish"]
    links = [(0, 3), (0, 4), (1, 2), (1, 3), (2, 5), (3, 5), (3, 6), (4, 6), (5, 7), (6, 7)]
    shapes = {0: "ellipse", 1: "ellipse", 3: "diamond"} if mixed_shapes else {}
    height = 72 if mixed_shapes else 70
    source = Diagram(
        [Node(i, label, NodeParams=NodeParams(width=170, height=height, shape=shapes.get(i, "roundrect")),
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
        assert after["NodeParams"]["width"] == 170 and after["NodeParams"]["height"] == height
    assert any(node["ports"] for node in wide["nodes"])
    assert any(edge["EdgeParams"]["waypoints"] for edge in wide["edges"])
    if mixed_shapes:
        assert {node["id"] for node in wide["nodes"] if node["NodeParams"]["shape"] == "ellipse"} == {0, 1}
        assert all(len(wide["nodes"][i]["ports"]) == 2 for i in (0, 1))
        assert wide["nodes"][3]["ports"] == []

    narrow = ArrangeForFrame(source, width=750, height=800, reflow=True)
    assert not any(node["ports"] for node in narrow["nodes"])
    assert not any(node["ports"] for node in source["nodes"])



def test_dense_reflow_uses_relationships_to_reduce_crossings_in_the_same_frame():
    links = [
        (0, 5), (0, 11), (0, 13), (1, 13), (1, 14), (2, 4), (2, 8), (2, 12),
        (2, 13), (2, 14), (2, 16), (3, 6), (3, 11), (4, 8), (5, 6), (5, 8),
        (5, 15), (6, 11), (6, 13), (6, 14), (6, 15), (6, 16), (7, 9), (7, 12),
        (7, 13), (8, 10), (9, 14), (9, 15), (10, 14), (10, 15), (11, 12), (12, 16),
    ]
    layout = LayoutParams(algorithm="elk-layered", direction="LR", gap=24, rank_gap=57, snap=False)
    source = Diagram(
        [Node(i, f"Unit {i}", NodeParams=NodeParams(width=140, height=55),
              NodeStyleParams=NodeStyleParams(font_size=16)) for i in range(17)],
        [Edge(str(i), a, b, EdgeParams=EdgeParams(routing="orthogonal")) for i, (a, b) in enumerate(links)],
        id="mixed-cases-17", LayoutParams=layout,
    )
    result = ArrangeForFrame(source, width=1000, height=680, reflow=True)
    review = ReviewRoutes(result)
    assert review["intersections"]["complete"] and review["overlaps"]["complete"]
    assert len(review["intersections"]["pairs"]) < 93
    assert len(review["overlaps"]["pairs"]) <= 12
    assert all(route["collisions"] == 0 for route in review["routes"])
    for before, after in zip(source["edges"], result["edges"]):
        assert {k: v for k, v in before.items() if k != "EdgeParams"} == {
            k: v for k, v in after.items() if k != "EdgeParams"
        }
        generated = {"waypoints", "source_port", "target_port"}
        assert {k: v for k, v in before["EdgeParams"].items() if k not in generated} == {
            k: v for k, v in after["EdgeParams"].items() if k not in generated
        }
        assert (before["EdgeParams"]["source_port"], before["EdgeParams"]["target_port"],
                before["EdgeParams"]["waypoints"]) == (None, None, [])
    assert [n["id"] for n in result["nodes"]] == list(range(17))
    assert all((n["NodeParams"]["width"], n["NodeParams"]["height"]) == (140, 55) for n in result["nodes"])


def test_explicit_reflow_retains_and_assesses_automatic_orthogonal_self_loop(tmp_path):
    source = Diagram(
        [Node(1, "Acquire", NodeParams=NodeParams(width=120, height=70, shape="ellipse")),
         Node("1", "Release", NodeParams=NodeParams(width=120, height=70, shape="ellipse")),
         Node("review", "Review", NodeParams=NodeParams(width=120, height=70))],
        [Edge("acquire", "review", 1, "Try", EdgeParams=EdgeParams(routing="orthogonal")),
         Edge(1, 1, 1, "Retry", EdgeParams=EdgeParams(routing="orthogonal"), metadata={"zero": -0.0}),
         Edge("1", 1, "1", "Success", EdgeParams=EdgeParams(routing="orthogonal"))],
        id="reflow-with-loop",
    )
    untouched = tmp_path / "source.diagram.json"
    Save(source, untouched)
    with pytest.raises(ValueError, match="self-loops require explicit reflow"):
        ArrangeForFrame(source, width=900, height=650)
    result = ArrangeForFrame(source, width=900, height=650, reflow=True)
    assert source == Open(untouched)
    review = ReviewRoutes(result)
    assert review["coverage"]["unassessed"] == 0
    assert review["intersections"]["complete"] and review["intersections"]["unassessed"] == 0
    assert not review["captions"]["problems"]
    loop = next(route for route in review["routes"] if route["id"] == 1)
    assert loop["selfLoop"] and loop["collisions"] == 0 and loop["path"].count(" L ") >= 4
    assert [(edge["id"], edge["source"], edge["target"], edge["label"]) for edge in result["edges"]] == [
        ("acquire", "review", 1, "Try"), (1, 1, 1, "Retry"), ("1", 1, "1", "Success"),
    ]
    assert math.copysign(1, result["edges"][1]["metadata"]["zero"]) == -1
    assert not result["edges"][1]["EdgeParams"]["waypoints"]
    moved_caption = Update(
        result, target=1, kind="edge",
        EdgeParams=EdgeParams(routing="orthogonal", label_offset_x=10),
    )
    replay = ArrangeForFrame(moved_caption, width=900, height=650, reflow=True)
    assert replay["edges"][1]["source"] == replay["edges"][1]["target"] == 1
    assert ReviewRoutes(replay)["coverage"]["unassessed"] == 0
    manual_loop = Update(
        result, target=1, kind="edge",
        EdgeParams=EdgeParams(routing="orthogonal", waypoints=[(100, 150), (100, 200)]),
    )
    with pytest.raises(ValueError, match="Automatic orthogonal self-loops"):
        ArrangeForFrame(manual_loop, width=900, height=650, reflow=True)
    Save(result, tmp_path / "proposal.diagram.json")
    assert Open(tmp_path / "proposal.diagram.json") == result


def test_automatic_loop_can_keep_compact_spread_routes_and_exact_relationships():
    labels = (
        "Categories", "CustomerCustomerDemo", "CustomerDemographics", "Customers",
        "EmployeeTerritories", "Employees", "Order Details", "Orders", "Products",
        "Regions", "Shippers", "Suppliers", "Territories",
    )
    endpoints = (
        (1, 2), (1, 3), (4, 12), (4, 5), (5, 5), (6, 8), (6, 7),
        (7, 10), (7, 3), (7, 5), (8, 11), (8, 0), (12, 9),
    )
    source = Diagram(
        [Node(i, label, NodeParams=NodeParams(width=max(124, 8 * len(label) + 28), height=50))
         for i, label in enumerate(labels)],
        [Edge(i, start, end, EdgeParams=EdgeParams(routing="orthogonal"),
              metadata={"zero": -0.0}) for i, (start, end) in enumerate(endpoints)],
        LayoutParams=LayoutParams(algorithm="elk-layered", direction="LR"),
    )
    proposal = ArrangeForFrame(source, 1280, 760, reflow=True)

    review = ReviewRoutes(proposal)
    assert not review["coverage"]["unassessed"]
    assert not review["intersections"]["pairs"]
    assert not review["overlaps"]["pairs"]
    assert all(route["collisions"] == 0 for route in review["routes"])
    assert [(edge["source"], edge["target"]) for edge in proposal["edges"]] == list(endpoints)
    assert [edge["id"] for edge in proposal["edges"]] == list(range(len(endpoints)))
    assert [node["NodeStyleParams"] for node in proposal["nodes"]] == [
        node["NodeStyleParams"] for node in source["nodes"]
    ]
    loop = proposal["edges"][4]["EdgeParams"]
    ports = {port["id"]: port for port in proposal["nodes"][5]["ports"]}
    start, end = ports[loop["source_port"]], ports[loop["target_port"]]
    assert start["side"] == end["side"] and start["offset"] != end["offset"]
    assert not loop["waypoints"]
    assert math.copysign(1, proposal["edges"][4]["metadata"]["zero"]) == -1
    assert not source["nodes"][5]["ports"]
    assert source["edges"][4]["EdgeParams"]["source_port"] is None

    readable = ArrangeForFrame(source, 1280, 760, reflow=True, minimum_font_size=24)
    assert [node["label"] for node in readable["nodes"]] == list(labels)
    assert all(node["NodeStyleParams"]["font_size"] == 24 for node in readable["nodes"])
    long_identifier = readable["nodes"][2]["NodeParams"]
    assert long_identifier["width"] > source["nodes"][2]["NodeParams"]["width"]
    assert long_identifier["height"] < 65
    routes = ReviewRoutes(readable)
    assert routes["intersections"]["complete"] and not routes["intersections"]["pairs"]
    assert routes["overlaps"]["complete"] and not routes["overlaps"]["pairs"]
    assert all(route["collisions"] == 0 for route in routes["routes"])
    assert [(edge["source"], edge["target"]) for edge in readable["edges"]] == list(endpoints)
    assert source["nodes"][2]["NodeStyleParams"]["font_size"] == 14


def test_hub_reflow_packs_intact_mixed_width_arms_into_readable_banks(tmp_path):
    nodes = [
        Node(1, "Collect", NodeParams=NodeParams(width=100, height=60, shape="ellipse")),
        Node("1", "Publish", NodeParams=NodeParams(width=90, height=46)),
        Node("verify", "Review recorded result", NodeParams=NodeParams(width=240, height=60)),
    ]
    edges = [
        Edge(1, 1, "1", EdgeParams=EdgeParams(routing="orthogonal"),
             metadata={"zero": -0.0, "ulp": math.nextafter(1.0, 2.0)}),
        Edge("1", "1", "verify", EdgeParams=EdgeParams(routing="orthogonal", direction="bidirectional")),
    ]
    for i in range(20):
        previous = f"source-{i}"
        nodes.append(Node(previous, f"Source for stage {i}",
                          NodeParams=NodeParams(width=142 + i % 5 * 14, height=46 + i % 5 * 3)))
        if i in (2, 19):
            for phase in range(3):
                name = f"prepare-{i}-{phase}"
                nodes.append(Node(name, f"Intermediate {i} / {phase}", NodeParams=NodeParams(width=135, height=56)))
                edges.append(Edge(name, previous, name, EdgeParams=EdgeParams(routing="orthogonal")))
                previous = name
        item = f"item-{i}"
        nodes.append(Node(item, f"Item {i}", NodeParams=NodeParams(width=112 + i % 4 * 12, height=50)))
        edges.append(Edge(item, previous, item, EdgeParams=EdgeParams(routing="orthogonal")))
        direction = "undirected" if i % 3 == 0 else "directed"
        edges.append(Edge(f"bridge-{i}", item, 1, EdgeParams=EdgeParams(routing="orthogonal", direction=direction)))
    source = Diagram(nodes, edges, LayoutParams=LayoutParams(algorithm="elk-layered", direction="LR",
                                                             rank_gap=55, gap=25, snap=False))
    result = ArrangeForFrame(source, width=1440, height=900, reflow=True)
    view = ReviewRoutes(result)
    assert view["intersections"]["complete"] and view["overlaps"]["complete"]
    assert not view["intersections"]["pairs"] and not view["overlaps"]["pairs"]
    assert all(route["collisions"] == 0 for route in view["routes"])
    assert {port["side"] for port in result["nodes"][0]["ports"]} == {"left", "right"}
    assert len([e for e in result["edges"] if e["EdgeParams"]["waypoints"]]) >= 20
    assert [(n["id"], n["label"]) for n in result["nodes"]] == [(n["id"], n["label"]) for n in source["nodes"]]
    assert [(e["id"], e["source"], e["target"], e["EdgeParams"]["direction"], e["metadata"])
            for e in result["edges"]] == [
        (e["id"], e["source"], e["target"], e["EdgeParams"]["direction"], e["metadata"]) for e in source["edges"]
    ]
    assert math.copysign(1, result["edges"][0]["metadata"]["zero"]) == -1
    assert not any(n["ports"] for n in source["nodes"])
    path = tmp_path / "folded.diagram.json"
    Save(result, path)
    assert Open(path) == result


@pytest.mark.parametrize(("direction", "along"), [("LR", "x"), ("BT", "y")])
def test_adjacent_stage_reflow_preserves_badges_and_typed_switch_fabric(direction, along, tmp_path):
    levels = []
    for level in range(8):
        shape = "diamond" if level in (2, 4, 6) else "ellipse"
        levels.append([
            Node(row if level == 0 else str(row) if level == 1 else f"{level}-{row}",
                 str(row) if level in (0, 7) else "abcdefghABCDEFGH"[(row + level) % 16],
                 NodeParams(width=48, height=40, shape=shape),
                 NodeStyleParams=NodeStyleParams(font_size=16),
                 metadata={"zero": -0.0, "ulp": math.nextafter(1., 2.)})
            for row in range(8)
        ])
    edges = []
    for level in range(7):
        for row in range(8):
            targets = (row, row ^ (1 << (level // 2))) if level % 2 else (row,)
            for target in targets:
                edges.append(Edge(f"{level}:{row}:{target}", levels[level][row]["id"], levels[level + 1][target]["id"],
                                  EdgeParams=EdgeParams(routing="orthogonal", direction="undirected"),
                                  EdgeStyleParams=EdgeStyleParams(width=1.5)))
    original = Diagram([node for stage in levels for node in stage], edges, id="staged-network",
                       ThemeParams=ThemeParams(font_family="Arial"),
                       LayoutParams=LayoutParams(direction=direction, gap=24, rank_gap=57, snap=False))
    result = ArrangeForFrame(original, width=1440, height=900, reflow=True)
    assert result["LayoutParams"] == original["LayoutParams"]
    assert all((n["NodeParams"]["width"], n["NodeParams"]["height"]) == (48, 40) for n in result["nodes"])
    assert all(math.copysign(1, n["metadata"]["zero"]) == -1 for n in result["nodes"])
    assert [(n["id"], n["label"], n["metadata"]) for n in result["nodes"]] == [
        (n["id"], n["label"], n["metadata"]) for n in original["nodes"]]
    assert [(e["id"], e["source"], e["target"], e["EdgeParams"]["direction"]) for e in result["edges"]] == [
        (e["id"], e["source"], e["target"], e["EdgeParams"]["direction"]) for e in original["edges"]]
    columns = [result["nodes"][i]["NodeParams"][along] for i in range(0, 64, 8)]
    assert len(set(columns)) == 8 and columns == sorted(columns, reverse=direction == "BT")
    review = ReviewRoutes(result)
    assert review["intersections"]["complete"] and len(review["intersections"]["pairs"]) <= 20
    assert review["overlaps"]["complete"] and len(review["overlaps"]["pairs"]) <= 1
    assert not any(route["collisions"] for route in review["routes"])
    assert any(e["EdgeParams"]["waypoints"] for e in result["edges"])
    assert not any(n["ports"] for n in original["nodes"])
    path = tmp_path / "staged-output.diagram.json"
    Save(result, path)
    assert Open(path) == result


@pytest.mark.parametrize("size,crossing_limit", [(30, 39), (38, 51)], ids=["dense", "dense-revisit"])
def test_dense_reflow_reduces_crossed_attachments_without_shrinking_cards(tmp_path, size, crossing_limit):
    nodes = [
        Node(i, f"Stage {i}", NodeParams=NodeParams(width=145, height=54),
             NodeStyleParams=NodeStyleParams(font_size=16),
             metadata={"zero": -0.0, "ulp": math.nextafter(1., 2.)})
        for i in range(size)
    ]
    links = []
    for i in range(size-1):
        links.append((i, i + 1))
        if i + 9 < size and i % 2 == 0:
            links.append((i, i + 7 + i % 3))
        if i + 13 < size and i % 3 == 0:
            links.append((i, i + 12))
    source = Diagram(nodes, [
        Edge(f"transfer-{i}", a, b, EdgeParams=EdgeParams(routing="orthogonal"),
             EdgeStyleParams=EdgeStyleParams(width=1.5))
        for i, (a, b) in enumerate(links)
    ], LayoutParams=LayoutParams(algorithm="elk-layered", direction="LR", gap=24, rank_gap=57, snap=False),
        ThemeParams=ThemeParams(font_family="Arial"))
    proposal = ArrangeForFrame(source, width=1440, height=900, reflow=True)
    review = ReviewRoutes(proposal)
    assert review["intersections"]["complete"] and len(review["intersections"]["pairs"]) <= crossing_limit
    assert review["overlaps"]["complete"] and not review["overlaps"]["pairs"]
    assert all(route["collisions"] == 0 for route in review["routes"])
    assert any(node["ports"] for node in proposal["nodes"])
    assert not any(node["ports"] for node in source["nodes"])
    assert not any(edge["EdgeParams"]["waypoints"] for edge in proposal["edges"])
    assert [(e["id"], e["source"], e["target"], e["EdgeStyleParams"]) for e in proposal["edges"]] == [
        (e["id"], e["source"], e["target"], e["EdgeStyleParams"]) for e in source["edges"]]
    assert all((n["NodeParams"]["width"], n["NodeParams"]["height"]) == (145, 54) for n in proposal["nodes"])
    assert all(math.copysign(1, n["metadata"]["zero"]) == -1 for n in proposal["nodes"])
    path = tmp_path / "reviewed-attachment-routes.diagram.json"
    Save(proposal, path)
    assert Open(path) == proposal


def test_reflow_compares_the_other_axis_for_a_small_branching_dependency_graph(tmp_path):
    ids = [1, "1", "fetch", "cache", "compile", "publish", "package", "metadata"]
    labels = [
        "Release pipeline\nEntry point", "Policy\nCompatibility review",
        "Retrieve\nVersioned inputs", "Reusable\nCompilation cache",
        "Native\nDistribution compilation", "Publish\nValidated artifact",
        "Package\nCompiled components", "Distribution\nMetadata generation",
    ]
    widths = [202, 262, 270, 305, 348, 219, 339, 356]
    links = [
        (0, 1), (0, 2), (0, 3), (0, 4), (1, 5), (2, 6), (2, 7), (2, 3),
        (2, 4), (4, 3), (4, 7), (4, 6), (3, 6), (7, 6), (6, 5),
    ]
    source = Diagram(
        [Node(identity, label, NodeParams=NodeParams(width=width, height=33),
              NodeStyleParams=NodeStyleParams(font_family="Arial", font_size=15))
         for identity, label, width in zip(ids, labels, widths)],
        [Edge(identity, ids[a], ids[b], EdgeParams=EdgeParams(routing="orthogonal", arrow_size=7),
              EdgeStyleParams=EdgeStyleParams(font_family="Arial", font_size=12, width=1.5),
              metadata={"zero": -0.0, "ulp": math.nextafter(1., 2.)})
         for identity, (a, b) in zip([0, 1, 2, 3, 4, 7, 8, 5, 6, 10, 12, 11, 9, 14, 13], links)],
        LayoutParams=LayoutParams(direction="LR"),
    )
    proposal = ArrangeForFrame(source, width=1440, height=900, reflow=True)
    review = ReviewRoutes(proposal)
    assert review["intersections"]["complete"] and len(review["intersections"]["pairs"]) == 1
    assert review["overlaps"]["complete"] and not review["overlaps"]["pairs"]
    assert all(route["collisions"] == 0 for route in review["routes"])
    assert [(n["id"], n["label"], n["NodeStyleParams"]) for n in proposal["nodes"]] == [
        (n["id"], n["label"], n["NodeStyleParams"]) for n in source["nodes"]
    ]
    assert [(e["id"], e["source"], e["target"], e["metadata"]) for e in proposal["edges"]] == [
        (e["id"], e["source"], e["target"], e["metadata"]) for e in source["edges"]
    ]
    assert all(math.copysign(1, e["metadata"]["zero"]) == -1 for e in proposal["edges"])
    assert proposal["LayoutParams"]["direction"] == "TB"
    assert source["LayoutParams"]["direction"] == "LR" and not any(n["ports"] for n in source["nodes"])
    path = tmp_path / "laid-out-branching-dependencies.diagram.json"
    Save(proposal, path)
    assert Open(path) == proposal


@pytest.mark.parametrize("captioned", [False, True], ids=["uncaptioned", "captioned"])
def test_reflow_refines_nested_connector_sides_without_changing_relationships(tmp_path, captioned):
    # Topology from Graphviz's public Clusters example, including feedback.
    groups = [("cluster_0", "process #1", "#14778c"), ("cluster_1", "process #2", "#395a96")]
    font = NodeStyleParams(font_family="Arial", font_size=18)
    nodes = []
    for i, (group, label, border) in enumerate(groups):
        nodes.append(Node("g:"+group, label, NodeParams(
            x=(i+1)*220, y=0, shape="group", width=195, height=274),
            NodeStyleParams=NodeStyleParams(font_family="Arial", font_size=18, fill="#f1f5f9", border_color=border)))
        nodes.extend(Node(f"n:{'ab'[i]}{j}", f"{'ab'[i]}{j}", NodeParams(
            x=22, y=60+j*51, parent="g:"+group, width=98, height=36), NodeStyleParams=font)
            for j in range(4))
    nodes.extend([
        Node("n:start", "start", NodeParams(x=20, y=80, width=98, height=36, shape="diamond"), NodeStyleParams=font),
        Node("n:end", "end", NodeParams(x=20, y=280, width=98, height=36), NodeStyleParams=font),
    ])
    links = [(0, "a0", "a1"), (1, "a1", "a2"), (3, "a2", "a3"), (6, "b0", "b1"),
             (7, "b1", "b2"), (9, "b2", "b3"), (11, "start", "a0"), (12, "start", "b0"),
             (2, "a1", "b3"), (8, "b2", "a3"), (4, "a3", "a0"), (5, "a3", "end"), (10, "b3", "end")]
    edges = [Edge(f"e:{i}", "n:"+source, "n:"+target, "Transfer" if i == 2 and captioned else "",
                  EdgeParams=EdgeParams(routing="orthogonal", arrow_size=7),
                  EdgeStyleParams=EdgeStyleParams(font_family="Arial", font_size=15, width=1.7),
                  metadata={"typed": [1, "1"], "zero": -0.0, "ulp": math.nextafter(1., 2.)})
             for i, source, target in links]
    source = Diagram(nodes, edges, id="clustered-feedback", LayoutParams=LayoutParams(
        direction="LR", header=38, padding=22, gap=22, rank_gap=30))
    source_path = tmp_path / "source.diagram.json"
    Save(source, source_path)

    proposal = ArrangeForFrame(source, width=1600, height=900, reflow=True)
    review = ReviewRoutes(proposal)
    assert source == Open(source_path) and not any(n["ports"] for n in source["nodes"])
    assert [(n["id"], n["label"], n["NodeParams"]["parent"], n["NodeStyleParams"]) for n in proposal["nodes"]] == [
        (n["id"], n["label"], n["NodeParams"]["parent"], n["NodeStyleParams"]) for n in source["nodes"]
    ]
    assert [(e["id"], e["source"], e["target"], e["label"], e["metadata"]) for e in proposal["edges"]] == [
        (e["id"], e["source"], e["target"], e["label"], e["metadata"]) for e in source["edges"]
    ]
    assert all(math.copysign(1, e["metadata"]["zero"]) == -1 for e in proposal["edges"])
    assert all(route["collisions"] == 0 for route in review["routes"])
    assert review["intersections"]["complete"] and review["overlaps"]["complete"]
    if captioned:
        assert review["captions"]["complete"] and not review["captions"]["problems"]
    assert sum(len(pair["points"]) for pair in review["intersections"]["pairs"]) == 2
    assert not review["overlaps"]["pairs"]
    assert any(n["ports"] for n in proposal["nodes"])
    assert not any(e["EdgeParams"]["waypoints"] for e in proposal["edges"])
    port_ids = {node["id"]: {port["id"] for port in node["ports"]} for node in proposal["nodes"]}
    used = {node["id"]: set() for node in proposal["nodes"]}
    for edge in proposal["edges"]:
        for end in ("source", "target"):
            port_id = edge["EdgeParams"][end+"_port"]
            if port_id is not None:
                used[edge[end]].add(port_id)
    assert used == port_ids
    target_path = tmp_path / "proposal.diagram.json"
    Save(proposal, target_path)
    assert Open(target_path) == proposal
