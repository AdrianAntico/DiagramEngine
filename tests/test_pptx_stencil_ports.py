"""Editable PowerPoint glue follows the documented flowchart silhouettes."""
import json
import struct
import tempfile
import unittest
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from diagramengine import Diagram, Edge, EdgeParams, EdgeStyleParams, Export, Node, NodeParams, NodeStyleParams, Port, ReviewRoutes


STENCILS = [
    ("input-output", "Input / output", (96000, 84000, 0)),
    ("preparation", "Preparation", (88000, 88000, 0)),
    ("off-page", "Off-page reference", (100000, 100000, 0)),
    ("manual-input", "Manual input", (100000, 100000, 15000)),
    ("manual-operation", "Manual operation", (96000, 84000, 0)),
]


def worksheet():
    nodes = []
    edges = []
    for index, (shape, label, _) in enumerate(STENCILS):
        y = index * 182 + 30
        nodes.append(Node(
            shape, label,
            NodeParams=NodeParams(shape=shape, x=30, y=y, width=200, height=126),
            NodeStyleParams=NodeStyleParams(fill="#EBF4F9", fill_end="#C1DBED", fill_angle=90),
            ports=[
                Port("primary", side="right", offset=.2),
                Port("review", side="right", offset=.8),
                Port("sync", side="top", offset=.25),
                Port("ordinary", side="left"),
            ],
        ))
        for name, offset, color in (("primary", .2, "#21629D"), ("review", .8, "#AF476E")):
            destination = f"{shape}-{name}"
            node_y = y + 126 * offset - 22
            nodes.append(Node(destination, name.title(), NodeParams=NodeParams(
                shape="roundrect", x=410, y=node_y, width=140, height=44)))
            edges.append(Edge(destination, shape, destination,
                EdgeParams=EdgeParams(routing="straight", source_port=name),
                EdgeStyleParams=EdgeStyleParams(color=color, width=4)))
    nodes.append(Node("ordinary-preset", "Standard I/O", NodeParams=NodeParams(
        shape="input-output", x=30, y=935, width=200, height=90),
        ports=[Port("standard", side="right")]))
    nodes.append(Node("midpoint-target", "Midpoint control", NodeParams=NodeParams(
        shape="rectangle", x=410, y=960, width=140, height=44)))
    edges.extend([
        Edge("incoming-sync", "midpoint-target", "manual-input",
             EdgeParams=EdgeParams(routing="straight", target_port="sync")),
        Edge("standard", "ordinary-preset", "midpoint-target",
             EdgeParams=EdgeParams(routing="straight", source_port="standard")),
    ])
    return Diagram(nodes, edges, id="editable-flowchart-ports",
                   metadata={"negative_zero": -0.0, "sample": 1.0000000000000002})


def _named(slide, kind):
    return {part.find(".//{*}cNvPr").get("name"): part for part in slide.findall(".//{*}" + kind)}


class EditableStencilPorts(unittest.TestCase):
    def test_stencil_contours_keep_offsets_and_preset_controls(self):
        doc = worksheet()
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "flowchart-ports.pptx"
            Export(doc, path)
            with ZipFile(path) as package:
                slide = ET.fromstring(package.read("ppt/slides/slide1.xml"))
                embedded = json.loads(ET.fromstring(package.read("customXml/item1.xml")).text)
        self.assertEqual(embedded["document"], doc)
        self.assertEqual(struct.pack(">d", embedded["document"]["metadata"]["negative_zero"]),
                         struct.pack(">d", -0.0))
        self.assertEqual(embedded["document"]["metadata"]["sample"].hex(), "0x1.0000000000001p+0")
        nodes, edges = _named(slide, "sp"), _named(slide, "cxnSp")
        self.assertFalse(slide.findall(".//{*}pic"))
        self.assertEqual(len(edges), len(doc["edges"]))
        for shape, label, (primary_x, review_x, sync_y) in STENCILS:
            with self.subTest(stencil=shape):
                node = nodes["DE node s:" + shape]
                geometry = node.find("./{*}spPr/{*}custGeom")
                sites = geometry.findall("./{*}cxnLst/{*}cxn")
                self.assertEqual(len(sites), 7)
                self.assertEqual(node.find(".//{*}t").text, label)
                self.assertIsNotNone(node.find("./{*}spPr/{*}gradFill"))
                guides = {item.get("name"): item.get("fmla") for item in geometry.findall(".//{*}gd")}
                for i, (x, y) in enumerate(((primary_x, 20000), (review_x, 80000), (25000, sync_y)), start=4):
                    site = sites[i].find("{*}pos")
                    self.assertEqual(guides[site.get("x")], f"*/ w {x} 100000")
                    self.assertEqual(guides[site.get("y")], f"*/ h {y} 100000")
                source_id = node.find(".//{*}cNvPr").get("id")
                for name, i in (("primary", 4), ("review", 5)):
                    edge = edges["DE edge s:" + shape + "-" + name]
                    use = edge.find(".//{*}stCxn")
                    self.assertEqual(use.attrib, {"id": source_id, "idx": str(i)})
                    self.assertEqual(edge.find(".//{*}endCxn").get("idx"), "1")
        self.assertEqual(edges["DE edge s:incoming-sync"].find(".//{*}endCxn").get("idx"), "6")
        self.assertEqual(nodes["DE node s:ordinary-preset"].find(".//{*}prstGeom").get("prst"),
                         "flowChartInputOutput")
        self.assertEqual(edges["DE edge s:standard"].find(".//{*}stCxn").get("idx"), "5")

    def test_database_sites_keep_separate_cylinder_connections(self):
        cylinder = Node("data", "Game data\nJSON files", NodeParams=NodeParams(
            shape="database", width=208, height=170, x=0, y=0),
            ports=[Port("statistics", side="bottom", offset=.29),
                   Port("merge", side="bottom", offset=.73),
                   Port("sync", side="left", offset=.25)])
        nodes = [cylinder, Node("midpoint", "Midpoint", NodeParams=NodeParams(shape="database", x=340, y=300))]
        edges = []
        for i, port in enumerate(("statistics", "merge")):
            name = "output-" + port
            nodes.append(Node(name, port, NodeParams=NodeParams(x=270 * i, y=210)))
            edges.append(Edge(name, "data", name, EdgeParams=EdgeParams(source_port=port)))
        edges.append(Edge("reverse", "midpoint", "data", EdgeParams=EdgeParams(target_port="sync")))
        doc = Diagram(nodes, edges, id="editable-database-ports", metadata={"signed_zero": -0.0})
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "database-ports.pptx"
            Export(doc, path)
            with ZipFile(path) as package:
                slide = ET.fromstring(package.read("ppt/slides/slide1.xml"))
                archived = json.loads(ET.fromstring(package.read("customXml/item1.xml")).text)
        shapes, connections = _named(slide, "sp"), _named(slide, "cxnSp")
        node = shapes["DE node s:data"]
        geometry = node.find("./{*}spPr/{*}custGeom")
        self.assertIsNotNone(geometry)
        self.assertEqual([span.text for span in node.findall(".//{*}t")], ["Game data", "JSON files"])
        body, rim = geometry.findall("./{*}pathLst/{*}path")
        self.assertEqual(len(body.findall("./{*}cubicBezTo")), 2)
        self.assertEqual(rim.get("fill"), "none")
        self.assertEqual(len(rim.findall("./{*}cubicBezTo")), 1)
        guides = {item.get("name"): item.get("fmla") for item in geometry.findall(".//{*}gd")}
        sites = geometry.findall("./{*}cxnLst/{*}cxn")
        node_id = node.find(".//{*}cNvPr").get("id")
        for i, (edge_id, role, x, y) in enumerate((
            ("output-statistics", "stCxn", 29000, 100000),
            ("output-merge", "stCxn", 73000, 100000),
            ("reverse", "endCxn", 0, 25000),
        ), 4):
            connection = connections["DE edge s:" + edge_id].find(".//{*}" + role)
            self.assertEqual(connection.attrib, {"id": node_id, "idx": str(i)})
            site = sites[i].find("{*}pos")
            self.assertEqual(guides[site.get("x")], f"*/ w {x} 100000")
            self.assertEqual(guides[site.get("y")], f"*/ h {y} 100000")
        self.assertEqual(shapes["DE node s:midpoint"].find(".//{*}prstGeom").get("prst"), "can")
        self.assertFalse(slide.findall(".//{*}pic"))
        self.assertEqual(archived["document"], doc)
        self.assertEqual(archived["document"]["metadata"]["signed_zero"].hex(), "-0x0.0p+0")

    def test_ellipse_sites_follow_the_curve_and_keep_cardinal_preset(self):
        oval = Node(1, "Check", NodeParams=NodeParams(shape="ellipse", x=40, y=50, width=200, height=80),
                    ports=[Port("out", side="right", offset=.2), Port("in", side="top", offset=.2)])
        cardinal = Node("1", "Record", NodeParams=NodeParams(shape="ellipse", x=420, y=10, width=120, height=80),
                        ports=[Port("left", side="left")])
        doc = Diagram([oval, cardinal], [
            Edge("forward", 1, "1", EdgeParams=EdgeParams(routing="orthogonal", source_port="out", target_port="left")),
            Edge("reverse", "1", 1, EdgeParams=EdgeParams(routing="straight", target_port="in")),
        ])
        self.assertRegex(ReviewRoutes(doc)["routes"][0]["path"], r"^M\s*220[, ]+66\b")
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "ellipse-ports.pptx"
            Export(doc, path)
            with ZipFile(path) as package:
                slide = ET.fromstring(package.read("ppt/slides/slide1.xml"))
                archived = json.loads(ET.fromstring(package.read("customXml/item1.xml")).text)
        shapes, connections = _named(slide, "sp"), _named(slide, "cxnSp")
        node = shapes["DE node n:1"]
        geometry = node.find("./{*}spPr/{*}custGeom")
        self.assertEqual(len(geometry.findall(".//{*}arcTo")), 2)
        guides = {item.get("name"): item.get("fmla") for item in geometry.findall(".//{*}gd")}
        sites = geometry.findall("./{*}cxnLst/{*}cxn")
        self.assertEqual(len(sites), 6)
        node_id = node.find(".//{*}cNvPr").get("id")
        for index, name, role, x, y in ((4,"forward","stCxn",90000,20000), (5,"reverse","endCxn",20000,10000)):
            self.assertEqual(connections["DE edge s:"+name].find(".//{*}"+role).attrib,
                             {"id":node_id,"idx":str(index)})
            site = sites[index].find("{*}pos")
            self.assertEqual(guides[site.get("x")], f"*/ w {x} 100000")
            self.assertEqual(guides[site.get("y")], f"*/ h {y} 100000")
        self.assertEqual(shapes["DE node s:1"].find(".//{*}prstGeom").get("prst"), "ellipse")
        self.assertEqual(connections["DE edge s:forward"].find(".//{*}endCxn").get("idx"), "2")
        self.assertEqual(connections["DE edge s:reverse"].find(".//{*}stCxn").get("idx"), "6")
        self.assertEqual(archived["document"], doc)
