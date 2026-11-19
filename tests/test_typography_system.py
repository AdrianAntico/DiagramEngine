"""Native design scales preserve authored visual and structural details."""

from copy import deepcopy
from pathlib import Path
import math
import runpy
import unittest

from diagramengine import (
    Arrange, DesignParams, DesignSpacingParams, Diagram, DiagramDocument, Discover,
    LayoutParams, Node, Restyle, TypographyParams,
)


examples = runpy.run_path(str(Path(__file__).resolve().parents[1] / "examples" / "typography-system.py"))


def non_typographic(document):
    value = deepcopy(document)
    for collection, field in (("nodes", "NodeStyleParams"), ("edges", "EdgeStyleParams")):
        for item in value[collection]:
            for token in ("font_size", "font_family", "font_weight"):
                item[field].pop(token, None)
    for setting in ("gap", "rank_gap", "padding", "header"):
        value["LayoutParams"].pop(setting)
    return value


class TypographySystemTest(unittest.TestCase):
    def test_two_designs_preserve_gradients_geometry_data_and_connectors(self):
        for name, before, after in examples["witness"]():
            with self.subTest(system=name):
                self.assertEqual(non_typographic(before), non_typographic(after))
                original = {item["id"]: item for item in before["nodes"]}
                nodes = {item["id"]: item for item in after["nodes"]}
                self.assertEqual(nodes[1], original[1])
                self.assertEqual(nodes["1"]["NodeStyleParams"]["font_size"], 16)
                self.assertEqual(math.copysign(1, nodes[1]["metadata"]["numerical_witness"][0]), -1)
                self.assertEqual(nodes[1]["metadata"]["numerical_witness"][1].hex(), "0x1.0000000000001p+0")
                size = lambda identity: nodes[identity]["NodeStyleParams"]["font_size"]
                self.assertGreater(size("preparation"), size("sources"))
                self.assertEqual(size("sources"), size("decode"))
                self.assertGreater(size("sources"), size("1"))
                self.assertGreater(size("1"), size("note"))
                caption = next(edge["EdgeStyleParams"] for edge in after["edges"] if edge["label"])
                self.assertEqual(caption["font_size"], size("note"))
                self.assertEqual(nodes["decode"]["NodeStyleParams"]["font_weight"], 700)
                self.assertEqual(nodes["decode"]["NodeStyleParams"]["font_family"],
                                 "Georgia" if name == "editorial" else "Segoe UI")
                self.assertEqual(caption["font_family"], "Arial" if name == "editorial" else "Consolas")
                self.assertEqual(after["LayoutParams"]["direction"], before["LayoutParams"]["direction"])

    def test_publication_roles_precise_appendix_and_override_precedence(self):
        source = Diagram([Node(1, "Exact source")], id=1)
        overview = Diagram([
            Node("section", "Section", metadata={"publicationRole": "section"}),
            Node("reference", "Related", metadata={"publicationRole": "relationship-link"}),
        ], id="1", metadata={"publicationIndex": {"source": 1, "version": 1}})
        book = DiagramDocument([overview, source])
        palette = examples["source_and_palette"]()[1][0]
        design = DesignParams(section_style=palette.node_style, typography=TypographyParams(scale=1.25))
        after = Restyle(book, design)
        self.assertEqual(after["pages"][-1], source)
        nodes = {node["id"]: node["NodeStyleParams"] for node in after["pages"][0]["nodes"]}
        self.assertEqual(nodes["section"]["font_size"], 25)
        self.assertEqual(nodes["section"]["fill_end"], palette.node_style.fill_end)
        self.assertEqual(nodes["reference"]["font_size"], 12.8)
        self.assertEqual(Restyle(book, design, preserve_original=False)["pages"][-1]["nodes"][0]["NodeStyleParams"]["font_size"], 16)

        typed = Diagram([Node(1, "Raw input"), Node("1", "Reviewed input")])
        revised = Restyle(typed, DesignParams(typography=TypographyParams(body_size=20)),
                          preserve_nodes=[1])
        self.assertEqual(revised["nodes"][0], typed["nodes"][0])
        self.assertEqual(revised["nodes"][1]["NodeStyleParams"]["font_size"], 20)

    def test_spacing_is_consumed_by_existing_explicit_arrangement(self):
        source = Diagram([Node("one"), Node("two")], LayoutParams=LayoutParams(algorithm="grid", columns=2))
        spaced = Restyle(source, DesignParams(spacing=DesignSpacingParams(gap=65)))
        self.assertEqual(spaced["nodes"], source["nodes"])
        self.assertEqual(spaced["LayoutParams"], source["LayoutParams"] | {"gap": 65})
        a, b = Arrange(spaced)["nodes"]
        self.assertEqual(b["NodeParams"]["x"] - a["NodeParams"]["x"] - a["NodeParams"]["width"], 65)

    def test_invalid_profiles_refuse_without_mutating_source(self):
        source = Diagram([Node(1)])
        original = deepcopy(source)
        for design in (
            DesignParams(typography={}),
            DesignParams(typography=TypographyParams(scale=True)),
            DesignParams(typography=TypographyParams(scale=float("nan"))),
            DesignParams(typography=TypographyParams(scale=0.99)),
            DesignParams(typography=TypographyParams(body_size=40, scale=2)),
            DesignParams(typography=TypographyParams(body_size=6, scale=2)),
            DesignParams(typography=TypographyParams(heading_family="<invalid>")),
            DesignParams(typography=TypographyParams(body_weight=950)),
            DesignParams(spacing=DesignSpacingParams(header=201)),
            DesignParams(spacing={"gap": 42}),
        ):
            with self.subTest(design=design), self.assertRaises(ValueError):
                Restyle(source, design)
        self.assertEqual(source, original)
        self.assertIn("heading_family", Discover("TypographyParams")["TypographyParams"])
        self.assertIn("rank_gap", Discover("DesignSpacingParams")["DesignSpacingParams"])
