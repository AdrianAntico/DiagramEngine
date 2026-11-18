import json
import tempfile
import unittest
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile
from diagramengine import Diagram, Node, Edge, Port, Export, NodeParams, EdgeParams, EdgeStyleParams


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


class NativeRectanglePorts(unittest.TestCase):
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
