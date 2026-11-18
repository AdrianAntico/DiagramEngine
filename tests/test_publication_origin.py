"""Native publications depend on occupied extent, not distance from world zero."""
import math
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET

import pytest
from diagramengine import Diagram, Edge, EdgeParams, Export, Node, NodeParams, Open


def prepared(dx=0, dy=0):
    return Diagram([
        Node(1, "Prepared", NodeParams=NodeParams(x=400+dx, y=300+dy, width=180, height=90)),
        Node("1", "Reviewed", NodeParams=NodeParams(x=800+dx, y=480+dy, width=180, height=90)),
    ], [Edge("supplied", 1, "1", "Prepared reference", EdgeParams=EdgeParams(routing="orthogonal"))],
        id="publication-origin", metadata={"zero": -0.0, "ulp": 1.0000000000000002})


def slide_size(path):
    with ZipFile(path) as archive:
        root = ET.fromstring(archive.read("ppt/presentation.xml"))
        size = root.find("{http://schemas.openxmlformats.org/presentationml/2006/main}sldSz")
        return int(size.attrib["cx"]), int(size.attrib["cy"])


def grouped_prepared(dx=0, dy=0):
    return Diagram([
        Node("frame", "Prepared workflow", NodeParams=NodeParams(x=400+dx, y=300+dy, width=1000, height=300, shape="group")),
        *[Node(id, label, NodeParams=NodeParams(x=40+i*310, y=90, width=180, height=90, parent="frame"))
          for i, (id, label) in enumerate([(1, "Prepared"), ("1", "Reviewed"), ("archive", "Archived")])],
    ], [Edge("supplied", 1, "1", "Prepared reference", EdgeParams=EdgeParams(routing="orthogonal")),
        Edge("retained", "1", "archive", "Retained reference", EdgeParams=EdgeParams(routing="orthogonal"))],
        id="publication-group", metadata={"zero": -0.0, "ulp": 1.0000000000000002})


def test_nested_group_graphics_are_translation_invariant(tmp_path):
    paths = [tmp_path / "group-base.pptx", tmp_path / "group-shifted.pptx"]
    for diagram, path in zip([grouped_prepared(), grouped_prepared(10000, -4000)], paths):
        Export(diagram, path)
        assert Open(path.with_suffix(".diagram.json")) == diagram
    with ZipFile(paths[0]) as first, ZipFile(paths[1]) as second:
        assert first.read("ppt/slides/slide1.xml") == second.read("ppt/slides/slide1.xml")
    assert slide_size(paths[0]) == slide_size(paths[1])


@pytest.mark.parametrize("dx,dy", [(10000, -4000), (-10000, 8000)])
def test_translation_preserves_canvas_and_native_values(tmp_path, dx, dy):
    original, shifted = prepared(), prepared(dx, dy)
    paths = [tmp_path / "base.pptx", tmp_path / "shifted.pptx"]
    for diagram, path in zip([original, shifted], paths):
        Export(diagram, path)
        restored = Open(path.with_suffix(".diagram.json"))
        assert restored == diagram
        assert math.copysign(1, restored["metadata"]["zero"]) == -1
        assert restored["metadata"]["ulp"].hex() == diagram["metadata"]["ulp"].hex()
    assert slide_size(paths[0]) == slide_size(paths[1])
    assert original == prepared()


def test_tiny_canvas_still_meets_native_office_minimum(tmp_path):
    d = Diagram([Node("tiny", "", NodeParams=NodeParams(x=10000, y=10000, width=36, height=30))])
    path = tmp_path / "tiny.pptx"
    Export(d, path)
    assert all(value >= 914400 for value in slide_size(path))


def test_genuinely_excessive_extent_still_refuses(tmp_path):
    d = Diagram([Node("a", "A", NodeParams=NodeParams(x=0, y=0)), Node("b", "B", NodeParams=NodeParams(x=10000, y=0))])
    path = tmp_path / "too-wide.pptx"
    with pytest.raises(ValueError):
        Export(d, path)
    assert not path.exists()
