import json
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import pytest

from diagramengine import Code, CopySection, Diagram, Edge, Export, Node, NodeParams, Open, PasteSection, Port, Save

VERTICES = [(0, 0.5), (0.2, 0), (0.8, 0), (1, 0.5), (0.8, 1), (0.2, 1)]


def test_vector_stencil_reuse_and_editable_geometry(tmp_path):
    gate = Node("gate", "Review", NodeParams=NodeParams(shape="polygon", vertices=VERTICES),
                ports=[Port("out", side="right", direction="output")])
    diagram = Diagram([gate, Node("publish", "Publish")], [Edge("next", "gate", "publish")])
    saved = tmp_path / "gate.json"
    Save(diagram, saved)
    assert Open(saved) == diagram
    namespace = {}
    exec(Code(diagram), namespace)
    assert namespace["diagram"] == diagram
    copied = PasteSection(diagram, CopySection(diagram, ["gate"]), x=240, y=300)
    assert copied["nodes"][-1]["id"] != "gate"
    assert copied["nodes"][-1]["ports"] == gate["ports"]
    assert copied["nodes"][-1]["NodeParams"]["vertices"] == gate["NodeParams"]["vertices"]
    deck = tmp_path / "gate.pptx"
    Export(diagram, deck)
    with ZipFile(deck) as archive:
        root = ET.fromstring(archive.read("ppt/slides/slide1.xml"))
        ns = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
        assert len(root.findall(".//a:custGeom/a:pathLst/a:path/a:lnTo", ns)) == 5
        assert len(root.findall(".//a:custGeom/a:cxnLst/a:cxn", ns)) == 4
        assert root.find(".//a:stCxn", ns) is not None
        assert json.loads(ET.fromstring(archive.read("customXml/item1.xml")).text)["document"] == diagram


@pytest.mark.parametrize("vertices", [[], [(0, 0), (0.5, 0.5), (1, 1)], [(0, 0), (2, 0), (0, 1)]])
def test_invalid_polygon_refuses(vertices):
    with pytest.raises(ValueError):
        Diagram([Node("x", NodeParams=NodeParams(shape="polygon", vertices=vertices))])


def test_existing_native_nodes_receive_an_empty_outline():
    document = Diagram([Node("x")])
    del document["nodes"][0]["NodeParams"]["vertices"]
    assert Open(document)["nodes"][0]["NodeParams"]["vertices"] == []
    assert "vertices" not in document["nodes"][0]["NodeParams"]
