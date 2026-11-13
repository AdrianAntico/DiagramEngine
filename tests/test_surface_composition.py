from xml.etree import ElementTree as ET
from zipfile import ZipFile

from diagramengine import Code, Diagram, Edge, EdgeStyleParams, Export, IsometricBlock, Node, NodeParams, NodeStyleParams, Open, Save


def test_pattern_mask_lighting_and_stroke_keep_native_geometry(tmp_path):
    outline = "M 0 0 L 1 0 C 1 .3 1 .7 1 1 L 0 1 Z"
    style = NodeStyleParams(
        pattern_path="M 0 1 L 1 0", pattern_size=8, pattern_color="#318FA4",
        mask_path="M 0 0 L 1 0 L .8 1 L 0 1 Z",
        stroke_end="#AA7FCC", glow_color="#62E6FF", glow_radius=5,
        halo_color="#4C67FF", halo_radius=12, shadow_x=4, shadow_y=7,
        shadow_color="#0C1932", shadow_radius=9,
    )
    panel = Node("panel", NodeParams=NodeParams(shape="path", path=outline), NodeStyleParams=style)
    link = Edge("link", "panel", "next", EdgeStyleParams=EdgeStyleParams(color="#62E6FF", stroke_end="#AA7FCC"))
    diagram = Diagram([panel, Node("next")], [link])
    file = tmp_path / "panel.json"
    Save(diagram, file)
    assert Open(file) == diagram
    scope = {}
    exec(Code(diagram), scope)
    assert scope["diagram"] == diagram
    deck = tmp_path / "panel.pptx"
    Export(diagram, deck)
    with ZipFile(deck) as archive:
        xml = ET.fromstring(archive.read("ppt/slides/slide1.xml"))
    ns = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
    assert len(xml.findall(".//a:ln/a:gradFill", ns)) == 2
    assert len(xml.findall(".//a:glow", ns)) == 1
    assert xml.find(".//a:outerShdw", ns) is not None
    assert xml.find(".//a:cubicBezTo", ns) is not None
    assert xml.find(".//a:stCxn", ns) is not None and xml.find(".//a:endCxn", ns) is not None


def test_isometric_equipment_has_compact_editable_motifs():
    params = dict(id="rack", x=12, y=40, width=76, depth=40, height=55)
    block = IsometricBlock(**params, detail="equipment")
    assert block == IsometricBlock(**params, detail="equipment")
    assert [n["id"] for n in block["nodes"]] == [
        "rack.left", "rack.right", "rack", "rack.bezel", "rack.lamps", "rack.vents", "rack.lid",
    ]
    assert all(n["NodeParams"]["shape"] == "path" for n in block["nodes"][3:])
    assert all(n["NodeStyleParams"]["fill_opacity"] == 0 for n in block["nodes"][3:])
