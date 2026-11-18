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


class PerpendicularPorts(unittest.TestCase):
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
