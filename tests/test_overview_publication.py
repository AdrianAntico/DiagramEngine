import importlib.util
import json
import math
from pathlib import Path
from zipfile import ZipFile

import pytest
from diagramengine import Code, Diagram, Edge, EdgeParams, Export, Node, NodeParams, Open, Save, ThemeParams, Update


def builder():
    path = Path(__file__).resolve().parents[1] / "examples" / "overview-detail-publication.py"
    spec = importlib.util.spec_from_file_location("publication_example", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.overview_detail


def supplied():
    path = Path(__file__).parent / "fixtures" / "shared-channels.json"
    return Open(json.loads(path.read_text(encoding="utf8"))[0]["document"])


def test_publication_keeps_exact_original_and_reconstructs(tmp_path):
    source = supplied()
    book = builder()(source)
    assert len(book["pages"]) == 5
    assert book["pages"][-1] == source
    overview, *details, _ = book["pages"]
    assert overview["metadata"]["publicationDetails"] == [
        {"node": node["id"], "page": detail["id"]}
        for node, detail in zip(overview["nodes"], details)
    ]
    nodes = book["pages"][-1]["nodes"]
    assert any(node["id"] == 1 for node in nodes)
    assert any(node["id"] == "1" for node in nodes)
    assert math.copysign(1, next(node for node in nodes if node["id"] == 1)["metadata"]["zero"]) == -1
    environment = {}
    exec(Code(book), environment)
    assert environment["diagram"] == book
    path = tmp_path / "grouped.pptx"
    Export(book, path)
    assert Open(path.with_suffix(".diagram.json")) == book
    with ZipFile(path) as archive:
        slides = [name for name in archive.namelist() if name.startswith("ppt/slides/slide") and name.endswith(".xml")]
        assert len(slides) == 5


def test_visible_locked_layers_are_preserved_and_hidden_layers_refuse():
    source = supplied()
    source["metadata"]["diagramStudioLayers"] = [{"id": "base", "name": "Base", "visible": True, "locked": True}]
    assert builder()(source)["pages"][-1] == source
    source["metadata"]["diagramStudioLayers"][0]["visible"] = False
    with pytest.raises(ValueError, match="Show every declared Studio layer"):
        builder()(source)
    assert source["metadata"]["diagramStudioLayers"][0]["visible"] is False


def test_publication_requires_declared_group_structure():
    for source in [Diagram([Node("a", "One")]),
                   Diagram([Node(str(i), str(i), NodeParams=NodeParams(shape="group")) for i in range(9)])]:
        with pytest.raises(ValueError, match="two to eight declared"):
            builder()(source)


def test_publication_separates_only_explicitly_independent_workflows(tmp_path):
    source = Diagram([
        Node(1, "Purchase request\nRequired fields", NodeParams=NodeParams(x=-1750, y=100),
             metadata={"signedZero": -0.0, "rate": math.nextafter(1.0, 2.0)}),
        Node("approve", "Review approval", NodeParams=NodeParams(x=-1380, y=100)),
        Node("1", "Scheduled inventory", NodeParams=NodeParams(x=1500, y=120)),
        Node("archive", "Archive snapshot", NodeParams=NodeParams(x=1870, y=120)),
    ], [
        Edge(1, 1, "approve", "Review", EdgeParams=EdgeParams(waypoints=[[-1500, 140]])),
        Edge("1", "archive", "1", "Retain", EdgeParams=EdgeParams(waypoints=[[1750, 160]])),
    ], id="flat-publication", title="Independent operating procedures")
    path = tmp_path / "source.json"
    Save(source, path)
    book = builder()(path)
    overview, purchase, inventory, original = book["pages"]
    assert original == Open(path) == source
    assert [node["label"] for node in overview["nodes"]] == ["Purchase request", "Scheduled inventory"]
    assert overview["edges"] == []
    assert [node["id"] for node in purchase["nodes"]] == [1, "approve"]
    assert [node["id"] for node in inventory["nodes"]] == ["1", "archive"]
    assert purchase["edges"][0]["EdgeParams"]["waypoints"] == [[250, 40]]
    assert inventory["edges"][0]["EdgeParams"]["waypoints"] == [[250, 40]]
    assert [inventory["edges"][0][key] for key in ("id", "source", "target")] == ["1", "archive", "1"]
    assert [node["NodeParams"]["x"] for node in purchase["nodes"]] == [0, 370]
    assert math.copysign(1, purchase["nodes"][0]["metadata"]["signedZero"]) == -1
    assert purchase["nodes"][0]["metadata"]["rate"].hex() == "0x1.0000000000001p+0"
    environment = {}
    exec(Code(book), environment)
    assert environment["diagram"] == book
    Export(book, tmp_path / "workflows.pptx")
    assert Open(tmp_path / "workflows.diagram.json") == book


def test_overview_inherits_dark_and_custom_theme_colors():
    source = supplied()
    source = Update(source, ThemeParams=ThemeParams(mode="ink", accent="#35c8d0", font_family="Arial"))
    book = builder()(source)
    assert all(page["ThemeParams"] == source["ThemeParams"] for page in book["pages"])
    for node in book["pages"][0]["nodes"]:
        assert node["NodeStyleParams"]["fill"] is None
        assert node["NodeStyleParams"]["color"] is None
        assert node["NodeStyleParams"]["border_color"] is None


def test_derived_ids_fit_valid_maximum_source_ids_and_keep_numeric_identity():
    source = supplied()
    source["id"] = "x" * 96
    book = builder()(source)
    assert book["pages"][-1]["id"] == source["id"]
    assert all(len(page["id"]) <= 96 for page in book["pages"])
    assert builder()(source) == book
    ids = []
    for identity in [1, 1.0, "1"]:
        source["id"] = identity
        ids.append(builder()(source)["pages"][0]["id"])
    assert ids[0] == ids[1]
    assert ids[0] != ids[2]


def test_connected_sections_keep_every_original_relationship(tmp_path):
    nodes = [Node(i if i != 2 else "1", f"Step {i}",
                  NodeParams=NodeParams(x=360 * i, y=100 * (i % 2))) for i in range(10)]
    ids = [node["id"] for node in nodes]
    edges = [Edge(i, ids[i], ids[i + 1], f"Step link {i}") for i in range(9)]
    edges.extend([Edge("feedback", ids[-1], 0, "Feedback"), Edge("fast-path", "1", 8, "Fast path")])
    source = Diagram(nodes, edges, id="connected-publication")
    book = builder()(source)
    overview, *sections, original = book["pages"]
    assert original == source and builder()(source) == book
    assert overview["metadata"]["publicationDetails"] == [
        {"node": node["id"], "page": detail["id"]}
        for node, detail in zip(overview["nodes"], sections)
    ]
    assert 2 <= len(sections) <= 8
    assert all(3 <= len(page["nodes"]) <= 8 for page in sections)
    memberships = {node["id"]: i for i, page in enumerate(sections) for node in page["nodes"]}
    assert set(memberships) == set(ids)
    boundary = {edge["id"] for edge in source["edges"]
                if memberships[edge["source"]] != memberships[edge["target"]]}
    assert len(overview["edges"]) == 1
    assert overview["edges"][0]["EdgeParams"]["direction"] == "bidirectional"
    assert set(overview["edges"][0]["metadata"]["source_connections"]) == boundary
    assert {edge["id"] for page in sections for edge in page["edges"]} == (
        {edge["id"] for edge in source["edges"]} - boundary
    )
    for page in sections:
        dx = {source["nodes"][ids.index(node["id"])]["NodeParams"]["x"] - node["NodeParams"]["x"]
              for node in page["nodes"]}
        assert len(dx) == 1
    path = tmp_path / "connected.pptx"
    Export(book, path)
    assert Open(path.with_suffix(".diagram.json")) == book


def test_nested_group_publication_keeps_original_links_and_world_waypoints():
    source = Diagram([
        Node("outer", "Service stack", NodeParams=NodeParams(shape="group", x=700, y=-400, width=1000, height=500)),
        Node(1, "Input", NodeParams=NodeParams(shape="group", parent="outer", x=40, y=60, width=420, height=260)),
        Node("1", "Output", NodeParams=NodeParams(shape="group", parent="outer", x=480, y=60, width=420, height=260)),
        Node("extract", "Extract", NodeParams=NodeParams(parent=1, x=20, y=80)),
        Node("check", "Check", NodeParams=NodeParams(parent=1, x=210, y=80)),
        Node("ship", "Ship", NodeParams=NodeParams(parent="1", x=40, y=80)),
    ], [
        Edge("step", "extract", "check", EdgeParams=EdgeParams(waypoints=[[900, -245]])),
        Edge(1, "check", "ship", EdgeParams=EdgeParams(direction="directed")),
        Edge("1", "ship", "check", EdgeParams=EdgeParams(direction="directed")),
    ])
    overview, inputs, outputs, appendix = builder()(source)["pages"]
    assert appendix == source
    assert [node["id"] for node in overview["nodes"]] == [1, "1"]
    assert [edge["metadata"]["source_connections"] for edge in overview["edges"]] == [[1, "1"]]
    assert overview["edges"][0]["label"] == "2 links"
    assert overview["edges"][0]["EdgeParams"]["direction"] == "bidirectional"
    assert inputs["nodes"][0]["NodeParams"]["parent"] is None
    assert inputs["edges"][0]["EdgeParams"]["waypoints"] == [[160, 95]]
    assert outputs["nodes"][0]["NodeParams"]["parent"] is None
    shared = Update(source, nodes=[Node("contract", "Shared contract", NodeParams=NodeParams(parent="outer"))],
                    edges=[Edge("uses", "extract", "contract", EdgeParams=EdgeParams(direction="directed"))])
    shared_book = builder()(shared)["pages"]
    assert shared_book[-1] == shared
    assert len(shared_book) == 5
    assert shared_book[0]["nodes"][-1]["metadata"] == {"source_node": "contract"}
    assert shared_book[-2]["nodes"][0]["NodeParams"]["parent"] is None
    assert shared_book[0]["edges"][-1]["metadata"]["source_connections"] == ["uses"]
    # Without the return link, the input-output-schema order follows native directions.
    directed = {**shared, "nodes": [shared["nodes"][0], shared["nodes"][2], shared["nodes"][1], *shared["nodes"][3:]],
                "edges": [edge for edge in shared["edges"] if edge["id"] != "1"]}
    ordered = builder()(directed)["pages"][0]
    assert [node["id"] for node in ordered["nodes"]] == [1, "1", "contract"]
    assert [edge["EdgeParams"]["direction"] for edge in ordered["edges"]] == ["directed", "directed"]
    invalid = Update(source, edges=[Edge("attached-outer", "extract", "outer")])
    with pytest.raises(ValueError, match="no attached links"):
        builder()(invalid)
