from xml.etree import ElementTree as ET
from zipfile import ZipFile

import pytest

from diagramengine import (
    Code, Diagram, Discover, Edge, Export, IsometricBlock, Node, NodeParams,
    Open, RadialInstrument, Save, SignalBundle, Update,
)


def test_sector_cubic_powerpoint_and_round_trip(tmp_path):
    ring = RadialInstrument("dial", 50, 60, segments=8, rings=2)
    target = Node("target", NodeParams=NodeParams(x=460, y=100))
    doc = Diagram([*ring["nodes"], target], [Edge("wire", "dial.1.1", "target")])
    path = tmp_path / "dial.json"
    Save(doc, path)
    assert Open(path) == doc
    namespace = {}
    exec(Code(doc), namespace)
    assert namespace["diagram"] == doc
    deck = tmp_path / "dial.pptx"
    Export(doc, deck)
    with ZipFile(deck) as archive:
        root = ET.fromstring(archive.read("ppt/slides/slide1.xml"))
        ns = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
        assert len(root.findall(".//a:cubicBezTo", ns)) == 32
        assert len(root.findall(".//a:stCxn", ns)) == 1
        assert len(root.findall(".//a:endCxn", ns)) == 1


def test_native_component_ids_and_editability():
    rack = IsometricBlock("rack", 20, 40, width=72, depth=36, slots=4)
    bundle = SignalBundle("signal", "rack", "sink", [(100, 70), (240, 70), (260, 90)])
    assert [part["id"] for part in rack["nodes"][:3]] == ["rack.left", "rack.right", "rack"]
    assert len(rack["nodes"]) == 7
    first, second = bundle["edges"]
    assert first["source"] == second["source"] == "rack"
    assert first["target"] == second["target"] == "sink"
    assert first["EdgeParams"]["waypoints"] != second["EdgeParams"]["waypoints"]
    doc = Diagram([*rack["nodes"], Node("sink")], bundle["edges"])
    updated = Update(doc, target="rack", label="Renamed rack")
    assert updated["edges"] == doc["edges"]
    assert "segments" in Discover("RadialInstrument")["RadialInstrument"]
    with pytest.raises(ValueError):
        SignalBundle("bad", "rack", "sink", [(100, 70), (100, 70)])
