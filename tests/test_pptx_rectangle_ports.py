import json
import math
import tempfile
import unittest
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile
from diagramengine import Diagram, Node, Edge, Port, Export, NodeParams, NodeStyleParams, EdgeParams, EdgeStyleParams


def controller(shape="rectangle"):
    geometry = {"shape": shape, "x": 20, "y": 30, "width": 180, "height": 200}
    if shape == "polygon":
        geometry["vertices"] = [[0, 0], [.75, 0], [1, .5], [.75, 1], [0, 1]]
    nodes = [
        Node("controller","Controller",NodeParams=NodeParams(**geometry),
             ports=[Port("commands",side="right",offset=.2),Port("health",side="right",offset=.8),
                    Port("return",side="left"),Port("sync",side="top",offset=.25)]),
        Node("motor","Drive control",NodeParams=NodeParams(shape="rectangle",x=400,y=30,width=140,height=80)),
        Node("log","Status monitor",NodeParams=NodeParams(shape="rectangle",x=400,y=150,width=140,height=80)),
    ]
    edges = [
        Edge("control","controller","motor",EdgeParams=EdgeParams(routing="straight",source_port="commands"),
             EdgeStyleParams=EdgeStyleParams(color="#D12765",width=4)),
        Edge("status","controller","log",EdgeParams=EdgeParams(routing="straight",source_port="health"),
             EdgeStyleParams=EdgeStyleParams(color="#126AB0",width=4)),
    ]
    return Diagram(nodes,edges,id="dual-output")


def rounded_controller():
    return Diagram([
        Node(1, "Source controller", NodeParams=NodeParams(shape="roundrect", x=20, y=120, width=180, height=100),
             NodeStyleParams=NodeStyleParams(radius=25, fill="#D3ECF1", fill_end="#7BAFCA", border_color="#20667C"),
             ports=[Port("primary", side="right", offset=.25), Port("health", side="right", offset=.75),
                    Port("sync", side="top", offset=.05)]),
        Node("1", "Square control", NodeParams=NodeParams(shape="roundrect", x=380, y=95, width=120, height=100),
             NodeStyleParams=NodeStyleParams(radius=0), ports=[Port("input", side="left", offset=.4)]),
        Node("ordinary", "Midpoint preset", NodeParams=NodeParams(shape="roundrect", x=390, y=235, width=120, height=80),
             ports=[Port("standard", side="left", offset=.5)]),
        Node("top", "Upstream", NodeParams=NodeParams(x=20, y=20, width=80, height=60)),
    ], [
        Edge("primary", 1, "1", EdgeParams=EdgeParams(routing="straight", source_port="primary", target_port="input")),
        Edge("health", 1, "ordinary", EdgeParams=EdgeParams(routing="straight", source_port="health", target_port="standard")),
        Edge("sync", "top", 1, EdgeParams=EdgeParams(routing="straight", target_port="sync")),
    ], id="roundrect-sites", metadata={"signed": -0.0, "limit": 1.0000000000000002})


def verify_rounded_ports(test, path, doc):
    with ZipFile(path) as pkg:
        slide = ET.fromstring(pkg.read("ppt/slides/slide1.xml"))
        native = json.loads(ET.fromstring(pkg.read("customXml/item1.xml")).text)["document"]
    test.assertEqual(native, doc)
    test.assertEqual(math.copysign(1, native["metadata"]["signed"]), -1)
    test.assertEqual(native["metadata"]["limit"].hex(), "0x1.0000000000001p+0")
    nodes = {shape.find(".//{*}cNvPr").get("name"): shape for shape in slide.findall(".//{*}sp")}
    controller = nodes["DE node n:1"]
    geometry = controller.find("./{*}spPr/{*}custGeom")
    test.assertEqual(controller.find(".//{*}t").text, "Source controller")
    test.assertIsNotNone(controller.find("./{*}spPr/{*}gradFill"))
    test.assertEqual(controller.find("./{*}spPr/{*}ln/{*}solidFill/{*}srgbClr").get("val"), "20667C")
    curve = geometry.find("./{*}pathLst/{*}path")
    test.assertEqual(curve.attrib, {})
    arcs = curve.findall("./{*}arcTo")
    test.assertEqual([arc.get("stAng") for arc in arcs], ["10800000", "16200000", "0", "5400000"])
    for arc in arcs:
        test.assertEqual(arc.get("wR"), "cornerRadius")
        test.assertEqual(arc.get("hR"), "cornerRadius")
        test.assertEqual(arc.get("swAng"), "5400000")
    guides = {item.get("name"): item.get("fmla") for item in geometry.findall(".//{*}gd")}
    test.assertEqual(guides["cornerRadius"], "*/ ss 25000 100000")
    test.assertEqual(guides["textInset"], "*/ cornerRadius 29289 100000")
    test.assertEqual(geometry.find("./{*}rect").attrib,
                     {"l": "textInset", "t": "textInset", "r": "textRight", "b": "textBottom"})
    sites = geometry.findall("./{*}cxnLst/{*}cxn")
    test.assertEqual(len(sites), 7)
    for index, (x, y) in enumerate(((100000, 25000), (100000, 75000), (5000, 0)), start=4):
        pos = sites[index].find("{*}pos")
        test.assertEqual(guides[pos.get("x")], f"*/ w {x} 100000")
        test.assertEqual(guides[pos.get("y")], f"*/ h {y} 100000")
    square, midpoint = nodes["DE node s:1"], nodes["DE node s:ordinary"]
    flat = square.find("./{*}spPr/{*}custGeom")
    test.assertFalse(flat.findall(".//{*}arcTo"))
    test.assertEqual(len(flat.findall(".//{*}cxn")), 5)
    test.assertEqual(midpoint.find("./{*}spPr/{*}prstGeom").get("prst"), "roundRect")
    edges = {edge.find(".//{*}cNvPr").get("name"): edge for edge in slide.findall(".//{*}cxnSp")}
    for edge_id, side, node, site in (
        ("primary", "st", controller, 4), ("primary", "end", square, 4),
        ("health", "st", controller, 5), ("health", "end", midpoint, 1),
        ("sync", "end", controller, 6),
    ):
        test.assertEqual(edges["DE edge s:" + edge_id].find(".//{*}" + side + "Cxn").attrib,
                         {"id": node.find(".//{*}cNvPr").get("id"), "idx": str(site)})
    test.assertFalse(slide.findall(".//{*}pic"))


class NativeRectanglePorts(unittest.TestCase):
    def test_roundrect_ports_keep_native_curves_and_fractional_sites(self):
        doc = rounded_controller()
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)/"rounded-ports.pptx"
            Export(doc, path)
            verify_rounded_ports(self, path, doc)

    def test_polygon_ports_follow_the_authored_contour(self):
        doc = controller("polygon")
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "contour.pptx"
            Export(doc, path)
            with ZipFile(path) as pkg:
                slide = ET.fromstring(pkg.read("ppt/slides/slide1.xml"))
                source = json.loads(ET.fromstring(pkg.read("customXml/item1.xml")).text)
            self.assertEqual(source["document"], doc)
            hub = next(s for s in slide.findall(".//{*}sp")
                       if s.find(".//{*}cNvPr").get("name") == "DE node s:controller")
            sites = hub.findall(".//{*}cxn")
            self.assertEqual(len(sites), 7)
            guides = {g.get("name"): g.get("fmla") for g in hub.findall(".//{*}gd")}
            for site, offset in zip(sites[4:6], (20000, 80000)):
                position = site.find("{*}pos")
                self.assertEqual(guides[position.get("x")], "*/ w 85000 100000")
                self.assertEqual(guides[position.get("y")], f"*/ h {offset} 100000")
            self.assertEqual(
                [edge.find(".//{*}stCxn").get("idx") for edge in slide.findall(".//{*}cxnSp")],
                ["4", "5"],
            )

    def test_destination_port_and_implicit_midpoint_keep_distinct_sites(self):
        d = controller()
        edges = [Edge("incoming","motor","controller",EdgeParams=EdgeParams(target_port="sync")),
                 Edge("middle","log","controller",EdgeParams=EdgeParams(target_port="return"))]
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)/"inputs.pptx"
            Export(Diagram(d["nodes"],edges),path)
            with ZipFile(path) as pkg:
                slide = ET.fromstring(pkg.read("ppt/slides/slide1.xml"))
            self.assertEqual([e.find(".//{*}endCxn").get("idx") for e in slide.findall(".//{*}cxnSp")],["6","1"])

    def test_named_glue_sites_and_unchanged_ordinary_rectangle(self):
        doc = controller()
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)/"control.pptx"
            Export(doc,path)
            with ZipFile(path) as pkg:
                slide = ET.fromstring(pkg.read("ppt/slides/slide1.xml"))
                source = json.loads(ET.fromstring(pkg.read("customXml/item1.xml")).text)
            self.assertEqual(source["document"],doc)
            nodes = {s.find(".//{*}cNvPr").get("name"):s for s in slide.findall(".//{*}sp")}
            hub = nodes["DE node s:controller"]
            sites = hub.findall("./{*}spPr/{*}custGeom/{*}cxnLst/{*}cxn")
            self.assertEqual(len(sites),7)
            guides = {g.get("name"):g.get("fmla") for g in hub.findall(".//{*}gd")}
            for site,side,fraction in zip(sites[4:],["right","right","top"],[20000,80000,25000]):
                pos = site.find("{*}pos")
                axis = "y" if side=="right" else "x"
                self.assertEqual(guides[pos.get(axis)],f"*/ {'h' if axis=='y' else 'w'} {fraction} 100000")
            self.assertEqual(nodes["DE node s:motor"].find(".//{*}prstGeom").get("prst"),"rect")
            self.assertEqual([e.find(".//{*}stCxn").get("idx") for e in slide.findall(".//{*}cxnSp")],["4","5"])
