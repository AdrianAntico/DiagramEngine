"""Literal orthogonal paths remain a single attached PowerPoint connector."""
import json
from pathlib import Path
import tempfile
import unittest
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from diagramengine import Diagram, Edge, EdgeParams, EdgeStyleParams, Export, Node, NodeParams, Port


def review_diagram():
    def equipment(key, label, x, y, side):
        return Node(key, label, NodeParams=NodeParams(x=x, y=y, width=100, height=60, parent="review"),
                    ports=[Port("link", side=side)])

    def connection(key, source, target, pins, color):
        return Edge(key, source, target,
                    EdgeParams=EdgeParams(routing="straight", source_port="link", target_port="link",
                                          waypoints=pins),
                    EdgeStyleParams=EdgeStyleParams(color=color, width=4))

    return Diagram([
        Node("review", "Design review", NodeParams=NodeParams(shape="group", x=0, y=0, width=820, height=345)),
        equipment("change", "Change request", 20, 50, "right"),
        equipment("approve", "Approval", 300, 240, "top"),
        equipment("release", "Release", 440, 50, "bottom"),
        equipment("audit", "Audit record", 685, 210, "left"),
    ], [
        connection("decision", "change", "approve", [(225, 80), (225, 185), (350, 185)], "#D12765"),
        connection("record", "release", "audit", [(490, 175), (650, 175), (650, 240)], "#126AB0"),
    ], id="perpendicular-review")


def blocked_corridors():
    def block(identity, x, y, ports=()):
        return Node(identity, identity, NodeParams=NodeParams(x=x, y=y, width=100, height=60), ports=ports)

    return Diagram([
        block("Input", 0, 100), block("Forecast", 200, 100), block("Output", 400, 100),
        block("Start", 600, 0, [Port("out", side="bottom")]), block("Review", 600, 120),
        block("Finish", 600, 240, [Port("in", side="top")]),
    ], [
        Edge("flow", "Input", "Output", "Supply",
             EdgeParams=EdgeParams(routing="orthogonal"),
             EdgeStyleParams=EdgeStyleParams(color="#D12765", width=4)),
        Edge("control", "Start", "Finish",
             EdgeParams=EdgeParams(routing="orthogonal", source_port="out", target_port="in"),
             EdgeStyleParams=EdgeStyleParams(color="#126AB0", width=4)),
    ], id="blocked-corridors")



def offset_corridors():
    def card(identity, label, x, y, ports=(), width=100, height=60):
        return Node(identity, label, NodeParams=NodeParams(x=x, y=y, width=width, height=height), ports=ports)

    return Diagram([
        card(1, "Intake", 0, 50, [Port("send", side="right")]),
        card("1", "Warehouse", 400, 190, [Port("receive", side="left")]),
        card("control", "Replica", 215, 115, width=70, height=70),
        card("collect", "Collect", 610, 0, [Port("send", side="bottom")]),
        card("archive", "Archive", 750, 360, [Port("receive", side="top")]),
        card("record", "Audit", 695, 175, width=70, height=70),
    ], [
        Edge(1, 1, "1",
             EdgeParams=EdgeParams(routing="orthogonal", source_port="send", target_port="receive"),
             EdgeStyleParams=EdgeStyleParams(color="#D12765", width=4)),
        Edge("1", "collect", "archive",
             EdgeParams=EdgeParams(routing="orthogonal", source_port="send", target_port="receive"),
             EdgeStyleParams=EdgeStyleParams(color="#126AB0", width=4)),
    ], id="offset-corridors")


class PerpendicularPorts(unittest.TestCase):
    def test_automatic_collisions_use_editable_elbows(self):
        doc = blocked_corridors()
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "corridors.pptx"
            Export(doc, path)
            with ZipFile(path) as archive:
                slide = ET.fromstring(archive.read("ppt/slides/slide1.xml"))
                payload = json.loads(ET.fromstring(archive.read("customXml/item1.xml")).text)
            self.assertEqual(payload["document"], doc)
            items = slide.findall(".//{*}cxnSp")
            self.assertEqual([e.find(".//{*}prstGeom").get("prst") for e in items], ["bentConnector5"] * 2)
            for edge, sites, guides in zip(items, [(3, 1), (2, 0)],
                                           [(5333, -15400000, 94667), (8889, -23400000, 91111)]):
                self.assertEqual(tuple(int(edge.find(".//{*}" + tag).get("idx"))
                                       for tag in ("stCxn", "endCxn")), sites)
                self.assertEqual(tuple(int(guide.get("fmla").split()[1])
                                       for guide in edge.findall(".//{*}gd")), guides)

    def test_offset_elbows_clear_shapes_in_both_directions(self):
        for reverse in (False, True):
            for blocked in (False, True):
                with self.subTest(reverse=reverse, blocked=blocked), tempfile.TemporaryDirectory() as folder:
                    doc = offset_corridors()
                    if reverse:
                        for node in doc["nodes"]:
                            node["NodeParams"]["x"] = 1200 - node["NodeParams"]["x"] - node["NodeParams"]["width"]
                            node["NodeParams"]["y"] = 800 - node["NodeParams"]["y"] - node["NodeParams"]["height"]
                            for port in node["ports"]:
                                port["side"] = {"right": "left", "left": "right",
                                                "top": "bottom", "bottom": "top"}[port["side"]]
                    if not blocked:
                        doc["nodes"][2]["NodeParams"]["y"] = 500
                        doc["nodes"][5]["NodeParams"]["x"] = 1400
                    path = Path(folder) / "corridors.pptx"
                    Export(doc, path)
                    with ZipFile(path) as archive:
                        slide = ET.fromstring(archive.read("ppt/slides/slide1.xml"))
                        payload = json.loads(ET.fromstring(archive.read("customXml/item1.xml")).text)
                    self.assertEqual(payload["document"], doc)
                    items = slide.findall(".//{*}cxnSp")
                    self.assertEqual([item["id"] for item in payload["objects"] if item["kind"] == "edge"], [1, "1"])
                    for item, sites in zip(items, ([(1, 3), (0, 2)] if reverse else [(3, 1), (2, 0)])):
                        geometry = item.find(".//{*}prstGeom")
                        self.assertEqual(geometry.get("prst"), "bentConnector3")
                        self.assertEqual([guide.get("fmla") for guide in geometry.findall(".//{*}gd")],
                                         ["val 64500" if reverse else "val 35500"] if blocked else [])
                        self.assertEqual(tuple(int(item.find(".//{*}" + tag).get("idx"))
                                               for tag in ("stCxn", "endCxn")), sites)

    def test_native_waypoints_and_connections(self):
        doc = review_diagram()
        # Include the single-corner route (which has no adjustable intermediate guides).
        for single_corner in (False, True):
            if single_corner:
                doc["edges"][0]["EdgeParams"]["waypoints"] = [[350, 80]]
                doc["edges"][1]["EdgeParams"]["waypoints"] = [[490, 240]]
            with self.subTest(single_corner=single_corner), tempfile.TemporaryDirectory() as folder:
                path = Path(folder) / "review.pptx"
                Export(doc, path)
                with ZipFile(path) as archive:
                    slide = ET.fromstring(archive.read("ppt/slides/slide1.xml"))
                    payload = json.loads(ET.fromstring(archive.read("customXml/item1.xml")).text)
                self.assertEqual(doc, payload["document"])
                edges = [item for item in payload["objects"] if item["kind"] == "edge"]
                self.assertEqual([item["waypointGeometry"] for item in edges], ["native-orthogonal"] * 2)
                connectors = slide.findall(".//{*}cxnSp")
                self.assertEqual(len(connectors), 2)
                for edge, sites, guides in zip(connectors, [(3, 0), (2, 1)],
                                               [(45652, 65625), (50000, 82051)]):
                    geom = edge.find(".//{*}prstGeom")
                    self.assertEqual(geom.get("prst"), "bentConnector2" if single_corner else "bentConnector4")
                    values = tuple(int(g.get("fmla").split()[1]) for g in geom.findall(".//{*}gd"))
                    self.assertEqual(values, () if single_corner else guides)
                    self.assertEqual(tuple(int(edge.find(".//{*}" + tag).get("idx"))
                                           for tag in ("stCxn", "endCxn")), sites)
