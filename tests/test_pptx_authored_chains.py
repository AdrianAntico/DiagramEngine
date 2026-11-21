import json
import math
import os
import shutil
import subprocess
import xml.etree.ElementTree as ET
from zipfile import ZipFile

import pytest

from diagramengine import (
    AddToSlide, Diagram, Edge, EdgeParams, EdgeStyleParams, Export, Node,
    NodeParams, Port, PptxFrameParams,
)

PINS = [(260, 166), (260, 104), (470, 104), (470, 296), (732, 296), (732, 350)]
EMU = 9525


def district_loop(dash="solid"):
    return Diagram(
        [Node("plant", "District cooling campus", NodeParams=NodeParams(
            x=20, y=34, width=1100, height=455, shape="group")),
         Node(1, "Supply pumps", NodeParams=NodeParams(
             x=70, y=112, width=124, height=80, parent="plant"),
              ports=[Port("feed", side="right", offset=.25)]),
         Node("1", "Heat exchanger", NodeParams=NodeParams(
             x=870, y=256, width=148, height=100, parent="plant"),
              ports=[Port("return", side="left", offset=.6)])],
        [Edge("loop", 1, "1", "Chilled water supply", EdgeParams=EdgeParams(
            routing="orthogonal", direction="bidirectional", source_port="feed",
            target_port="return", label_offset_y=-20, waypoints=PINS),
              EdgeStyleParams=EdgeStyleParams(color="#17688f", width=4, dash=dash),
              metadata={"signed_zero": -0.0, "binary64": 1.0000000000000002})],
        id="district-cooling",
    )


def inspect(path):
    with ZipFile(path) as deck:
        slide = ET.fromstring(deck.read("ppt/slides/slide1.xml"))
        archive = json.loads(ET.fromstring(deck.read("customXml/item1.xml")).text)
    return slide, archive


def shape_identity(shape):
    return int(shape.find("./*/{*}cNvPr").get("id"))


def geometry(shape):
    transform = shape.find("./{*}spPr/{*}xfrm")
    x, y = (int(transform.find("{*}off").get(key)) for key in ("x", "y"))
    w, h = (int(transform.find("{*}ext").get(key)) for key in ("cx", "cy"))
    return (x, y, w, h), (transform.get("flipH") == "1", transform.get("flipV") == "1")


def assert_route(slide, archive, offset):
    mapping = archive["objects"]
    lookup = {item["kind"]: item for item in mapping if item["kind"] in {"edge", "edge-label"}}
    edge = lookup["edge"]
    assert edge["id"] == "loop"
    assert edge["waypointGeometry"] == "native-chain"
    assert edge["routeSegments"] == 7
    joints = sorted((obj for obj in mapping if obj["kind"] == "edge-joint"), key=lambda obj: obj["joint"])
    parts = sorted((obj for obj in mapping if obj["kind"] == "edge-part"), key=lambda obj: obj["segment"])
    assert [obj["joint"] for obj in joints] == list(range(1, 7))
    assert [obj["segment"] for obj in parts] == list(range(2, 8))
    assert all(obj["id"] == edge["id"] for obj in joints + parts)
    nodes = {obj["id"]: obj["object"] for obj in mapping if obj["kind"] == "node"}
    endpoints = [nodes[1], *(obj["object"] for obj in joints), nodes["1"]]
    assert not slide.findall(".//{*}pic")
    shapes = {shape_identity(shape): shape for shape in slide.findall(".//{*}sp")}
    connectors = {shape_identity(shape): shape for shape in slide.findall(".//{*}cxnSp")}
    assert len(connectors) == 7
    for index, obj in enumerate([edge, *parts]):
        segment = connectors[obj["object"]]
        assert segment.find("./{*}spPr/{*}prstGeom").get("prst") == "line"
        assert [int(segment.find(".//{*}" + side).get("id")) for side in ("stCxn", "endCxn")] == endpoints[index:index + 2]
        assert [int(segment.find(".//{*}" + side).get("idx")) for side in ("stCxn", "endCxn")] == [
            4 if index == 0 else 0, 4 if index == 6 else 0,
        ]
        assert [segment.find(".//{*}" + marker).get("type") for marker in ("headEnd", "tailEnd")] == [
            "triangle" if index == 0 else "none", "triangle" if index == 6 else "none",
        ]
        if offset is not None:
            points = [(214, 166), *PINS, (890, 350)]
            (x, y, w, h), flips = geometry(segment)
            a, b = points[index:index+2]
            placements = (min(a[0], b[0]) - offset[0], min(a[1], b[1]) - offset[1],
                          abs(a[0] - b[0]), abs(a[1] - b[1]))
            assert (x, y, w, h) == tuple(value * EMU for value in placements)
            assert flips == (a[0] > b[0], a[1] > b[1])
    for obj in joints:
        shape = shapes[obj["object"]]
        assert len(shape.findall(".//{*}cxn")) == 1
        assert shape.find("./{*}spPr/{*}noFill") is not None
    caption = shapes[lookup["edge-label"]["object"]]
    assert caption.find(".//{*}t").text == "Chilled water supply"
    if offset is not None:
        (x, y, w, h), _ = geometry(caption)
        assert (x + w / 2) / EMU == pytest.approx(470 - offset[0], abs=.001)
        assert (y + h / 2) / EMU == pytest.approx(258 - offset[1], abs=.001)
    metadata = archive["document"]["edges"][0]["metadata"]
    assert math.copysign(1, metadata["signed_zero"]) == -1
    assert metadata["binary64"] == 1.0000000000000002


def test_authored_chain_has_native_connectors_and_editable_caption(tmp_path):
    document = district_loop()
    path = tmp_path / "campus.pptx"
    Export(document, path)
    old_slide, archive = inspect(path)
    assert_route(old_slide, archive, offset=(20, 34))
    assert archive["document"] == document

    library = os.environ.get("DIAGRAMENGINE_R_LIBRARY")
    if library:
        rscript = os.environ.get("DIAGRAMENGINE_RSCRIPT") or shutil.which("Rscript")
        assert rscript, "DIAGRAMENGINE_R_LIBRARY requires Rscript"
        r_source = tmp_path / "export.R"
        r_source.write_text(
            "args <- commandArgs(TRUE)\n"
            ".libPaths(c(args[1], .libPaths()))\n"
            "library(DiagramEngine)\n"
            "Export(Open(args[2]), args[3])\n", encoding="utf-8",
        )
        r_deck = tmp_path / "campus-r.pptx"
        subprocess.run([rscript, "--vanilla", str(r_source), library,
                        str(path.with_suffix(".diagram.json")), str(r_deck)], check=True, timeout=25)
        r_slide, r_archive = inspect(r_deck)
        assert_route(r_slide, r_archive, offset=(20, 34))
        assert r_archive["document"] == archive["document"]
        assert r_archive["objects"] == archive["objects"]


def test_dashed_long_route_keeps_exact_pins_in_companion(tmp_path):
    path = tmp_path / "dashed.pptx"
    Export(district_loop(dash="dashed"), path)
    slide, archive = inspect(path)
    assert len(slide.findall(".//{*}cxnSp")) == 1
    edge = next(obj for obj in archive["objects"] if obj["kind"] == "edge")
    assert edge["waypointGeometry"] == "companion-only"
    assert archive["document"]["edges"][0]["EdgeParams"]["waypoints"] == [list(pin) for pin in PINS]


def test_embedded_chain_keeps_all_connections_within_component(tmp_path):
    pptx = pytest.importorskip("pptx")
    book = pptx.Presentation()
    slide = book.slides.add_slide(book.slide_layouts[6])
    manifest = AddToSlide(district_loop(), slide, PptxFrameParams(
        left=0, top=0, width=int(book.slide_width), height=int(book.slide_height),
    ))
    assert manifest["connectors_hoisted"]
    assert not any("manual waypoints" in item for item in manifest["not_represented"])
    path = tmp_path / "embedded.pptx"
    book.save(path)
    with ZipFile(path) as deck:
        root = ET.fromstring(deck.read("ppt/slides/slide1.xml"))
        companion = next(name for name in deck.namelist() if name.startswith("customXml/item") and name.endswith(".xml"))
        archive = json.loads(ET.fromstring(deck.read(companion)).text)
    assert_route(root, archive, offset=None)
    assert len(root.findall("./{*}cSld/{*}spTree/{*}cxnSp")) == 7
