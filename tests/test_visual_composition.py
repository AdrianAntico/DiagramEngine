import json
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from diagramengine import (
    Code, Diagram, Edge, EdgeStyleParams, Export, Node, NodeStyleParams, Open, ThemeParams,
)


def test_native_gradient_glow_and_editable_connector(tmp_path):
    document = Diagram(
        [Node("start", NodeStyleParams=NodeStyleParams(
            fill="#ABCDEF", fill_middle="#577799", fill_end="#123456",
            fill_angle=115, fill_middle_position=.25, fill_opacity=.4,
            fill_end_opacity=.8, glow_color="#4CDDFF", glow_radius=8,
        )), Node("end")],
        [Edge("signal", "start", "end", EdgeStyleParams=EdgeStyleParams(
            glow_color="#AC71FF", glow_radius=11,
        ))],
        ThemeParams=ThemeParams(mode="holographic"),
    )
    namespace = {}
    exec(Code(document), namespace)
    assert namespace["diagram"] == document

    path = tmp_path / "composition.pptx"
    Export(document, path)
    a = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
    with ZipFile(path) as deck:
        xml = ET.fromstring(deck.read("ppt/slides/slide1.xml"))
        assert [stop.attrib["pos"] for stop in xml.findall(".//a:gsLst/a:gs", a)] == [
            "0", "25000", "100000",
        ]
        assert [s.attrib["val"] for s in xml.findall(".//a:gs/a:srgbClr/a:alpha", a)] == [
            "40000", "60000", "80000",
        ]
        assert xml.find(".//a:gradFill/a:lin", a).attrib["ang"] == "6900000"
        assert len(xml.findall(".//a:glow", a)) == 2
        assert xml.find(".//a:stCxn", a) is not None
        assert xml.find(".//a:endCxn", a) is not None
        assert json.loads(ET.fromstring(deck.read("customXml/item1.xml")).text)["document"] == document


def test_legacy_visual_styles_restore_defaults_without_mutating_input():
    old = Diagram([Node("a"), Node("b")], [Edge("ab", "a", "b")])
    for name in ("fill_end", "fill_middle", "fill_opacity", "glow_color"):
        del old["nodes"][0]["NodeStyleParams"][name]
    del old["edges"][0]["EdgeStyleParams"]["glow_radius"]
    restored = Open(old)
    assert restored == Diagram([Node("a"), Node("b")], [Edge("ab", "a", "b")],
                               id=old["id"])
    assert "fill_end" not in old["nodes"][0]["NodeStyleParams"]
