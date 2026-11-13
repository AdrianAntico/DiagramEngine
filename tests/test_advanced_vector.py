from copy import deepcopy
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import pytest

from diagramengine import Code, Diagram, Edge, Export, Node, NodeParams, NodeStyleParams, Open, Save

PATH = "M 0 0 L 1 0 C 1 .3 1 .7 1 1 L 0 1 Z M .2 .2 L .2 .8 L .8 .8 L .8 .2 Z"
STOPS = [(0, "#E2FFFF", .7), (.22, "#56BCCA", .8), (.7, "#284166", .9), (1, "#122443", 1)]


def test_compound_path_radial_fill_and_connector(tmp_path):
    shape = Node("lens", "Optical panel", NodeParams=NodeParams(shape="path", path=PATH),
                 NodeStyleParams=NodeStyleParams(fill_kind="radial", fill_stops=STOPS),
                 metadata={"measurement": 1.0000000000000002})
    diagram = Diagram([shape, Node("output")], [Edge("signal", "lens", "output")])
    file = tmp_path / "lens.json"
    Save(diagram, file)
    assert Open(file) == diagram
    scope = {}
    exec(Code(diagram), scope)
    assert scope["diagram"] == diagram
    legacy = deepcopy(diagram)
    legacy["nodes"][1]["NodeParams"].pop("clip_path")
    assert Open(legacy) == diagram

    deck = tmp_path / "lens.pptx"
    Export(diagram, deck)
    with ZipFile(deck) as archive:
        xml = ET.fromstring(archive.read("ppt/slides/slide1.xml"))
    a = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
    assert len(xml.findall(".//a:custGeom/a:pathLst/a:path/a:moveTo", a)) == 2
    assert len(xml.findall(".//a:cubicBezTo", a)) == 1
    assert xml.find(".//a:gradFill/a:path", a).get("path") == "circle"
    assert len(xml.findall(".//a:gradFill/a:gsLst/a:gs", a)) == 4
    assert xml.find(".//a:stCxn", a) is not None
    assert xml.find(".//a:endCxn", a) is not None


@pytest.mark.parametrize("path", ["M .3 .4", "M 0 0 L 2 1", "M 0 0 A .3 .5", "M 0 0 L 1 1 <script>", "Z", " "])
def test_invalid_vector_refuses(path):
    with pytest.raises(ValueError):
        Node("bad", NodeParams=NodeParams(shape="path", path=path))


def test_invalid_gradient_refuses():
    with pytest.raises(ValueError):
        Node("bad", NodeStyleParams=NodeStyleParams(fill_stops=[(0, "#000000", 1), (.4, "#FFFFFF", 1)]))
