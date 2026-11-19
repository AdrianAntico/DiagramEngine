"""Qualify the installed role-based design API across native round trips."""

from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
import math
import runpy
import unittest

from diagramengine import (
    Code, DesignParams, DiagramDocument, Discover, EdgeStyleParams, NodeStyleParams,
    Open, Restyle, Save, ThemeParams, Update,
)

example = runpy.run_path(str(Path(__file__).resolve().parents[1] / "examples" / "design-system.py"))


def without_design(document):
    value = deepcopy(document)
    del value["ThemeParams"]
    for item in value["nodes"]:
        del item["NodeStyleParams"]
    for item in value["edges"]:
        del item["EdgeStyleParams"]
    return value


class DesignSystemTest(unittest.TestCase):
    def test_full_role_coverage_typed_protection_and_native_round_trips(self):
        source = example["diagram"]()
        before = deepcopy(source)
        day, night = example["designs"]()
        for design in (day, night):
            with self.subTest(theme=design.theme.mode):
                result = Restyle(source, design, preserve_nodes=[1], preserve_edges=["archive"])
                self.assertEqual(without_design(result), without_design(source))
                nodes = {item["id"]: item for item in result["nodes"]}
                self.assertEqual(nodes[1], next(item for item in source["nodes"] if type(item["id"]) is int))
                self.assertEqual(nodes["1"]["NodeStyleParams"]["fill"], design.node_style.fill)
                self.assertEqual(nodes["sources"]["NodeStyleParams"]["fill"], design.group_style.fill)
                self.assertEqual(nodes["note"]["NodeStyleParams"]["fill"], design.note_style.fill)
                self.assertEqual(nodes["decode"]["NodeStyleParams"]["fill"], design.technical_style.fill)
                edges = {item["id"]: item for item in result["edges"]}
                self.assertEqual(edges["archive"], next(item for item in source["edges"] if item["id"]=="archive"))
                self.assertEqual(edges["stream"]["EdgeStyleParams"]["width"], design.edge_style.width)
                self.assertEqual(math.copysign(1, nodes[1]["metadata"]["numerical_witness"][0]), -1)
                self.assertEqual(nodes[1]["metadata"]["numerical_witness"][1].hex(), "0x1.0000000000001p+0")
                with TemporaryDirectory() as folder:
                    path = Path(folder) / "restyled.json"
                    Save(result, path)
                    self.assertEqual(Open(path), result)
                namespace = {}
                exec(Code(result), namespace)
                self.assertEqual(namespace["diagram"], result)
        self.assertEqual(source, before)

    def test_complete_role_replacement_and_detached_style_arrays(self):
        source = example["diagram"]()
        stops = [[0, "#FCFDFF", 1], [1, "#CBDDE8", 1]]
        result = Restyle(source, DesignParams(node_style=NodeStyleParams(fill_stops=stops)))
        self.assertEqual(result["ThemeParams"], source["ThemeParams"])
        self.assertEqual(result["nodes"][0], source["nodes"][0])  # Group role omitted.
        self.assertEqual(result["edges"], source["edges"])
        target = next(item for item in result["nodes"] if item["id"] == "1")
        sibling = next(item for item in result["nodes"] if item["id"] == "reader")
        target["NodeStyleParams"]["fill_stops"][0][1] = "#000000"
        self.assertEqual(sibling["NodeStyleParams"]["fill_stops"], stops)
        self.assertEqual(stops[0][1], "#FCFDFF")

    def test_document_reuses_system_with_exact_page_keys(self):
        first = example["diagram"]()
        second = deepcopy(first)
        first["id"], second["id"] = 1, "1"
        source = DiagramDocument([first, second], title="Publication views")
        design = DesignParams(theme=ThemeParams(mode="hud"), edge_style=EdgeStyleParams(width=3))
        result = Restyle(source, design)
        self.assertEqual([page["id"] for page in result["pages"]], [1, "1"])
        self.assertEqual(result["title"], source["title"])
        for page, original in zip(result["pages"], source["pages"]):
            self.assertEqual(without_design(page), without_design(original))
            self.assertEqual(page["ThemeParams"]["mode"], "hud")
        with self.assertRaisesRegex(ValueError, "page-local"):
            Restyle(source, design, preserve_nodes=[1])

    def test_refuses_invalid_roles_and_unknown_or_duplicate_protected_ids(self):
        source = example["diagram"]()
        source = Update(source, target=1, label="Keep this source")
        before = deepcopy(source)
        for design, fields, reason in (
            ({}, {}, "DesignParams"),
            (DesignParams(node_style=EdgeStyleParams()), {}, "NodeStyleParams"),
            (DesignParams(node_style=NodeStyleParams(border_style="invalid")), {}, "Invalid"),
            (DesignParams(), {"preserve_nodes":[1, 1.0]}, "must be distinct"),
            (DesignParams(), {"preserve_nodes":["other"]}, "Unknown preserved node"),
            (DesignParams(), {"preserve_edges":[1]}, "Unknown preserved connection"),
        ):
            with self.subTest(reason=reason), self.assertRaisesRegex(ValueError, reason):
                Restyle(source, design, **fields)
        self.assertEqual(source, before)
        self.assertIn("technical_style", Discover("DesignParams")["DesignParams"])
        self.assertIn("preserve_edges", Discover("Restyle")["Restyle"])
