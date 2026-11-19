"""Editable PowerPoint glue follows the documented flowchart silhouettes."""
import json
import struct
import tempfile
import unittest
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from diagramengine import Diagram, Edge, EdgeParams, EdgeStyleParams, Export, Node, NodeParams, NodeStyleParams, Port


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
