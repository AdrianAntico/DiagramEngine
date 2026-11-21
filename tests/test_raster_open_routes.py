"""Verify editable open routes while rejecting unclear terminal geometry."""

from importlib.util import find_spec
from io import BytesIO
import math
from unittest import TestCase, skipUnless
from unittest.mock import patch

from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct


@skipUnless(find_spec("PIL") and find_spec("numpy"), "Offline raster needs Pillow and NumPy")
class RasterOpenRoutes(TestCase):
    @staticmethod
    def fixture(kind="open", reverse=False):
        from PIL import Image, ImageDraw

        image = Image.new("RGB", (550, 310), "white")
        pen = ImageDraw.Draw(image)
        for box in ((22, 54, 122, 115), (390, 161, 498, 232)):
            pen.rectangle(box, outline="black", width=2)
        points = [
            (x, round(198 - 115 * ((390 - x) / 268) ** 2))
            for x in range(122, 391)
        ]
        if reverse:
            points.reverse()
        tip = points[-1]
        if kind == "tip_gap":
            points = points[:-8]
            tip = points[-1]
        base = points[-19]
        angle = math.atan2(tip[1] - base[1], tip[0] - base[0])
        wings = [
            (round(base[0] - width * math.sin(angle)), round(base[1] + width * math.cos(angle)))
            for width in (-11, 11)
        ]
        if kind == "hollow":
            pen.line(points[:-19] + [base], fill="black", width=2)
            pen.line((*wings, tip, wings[0]), fill="black", width=2)
        else:
            pieces = (points[:100], points[110:]) if kind == "shaft_gap" else (points,)
            for piece in pieces:
                pen.line(piece, fill="black", width=2)
            if kind == "diamond":
                x, y = base
                tail = (round(x - 17 * math.cos(angle)), round(y - 17 * math.sin(angle)))
                pen.polygon((tip, wings[0], tail, wings[1]), fill="black")
            elif kind != "headless":
                pen.line((wings[0], tip, wings[1]), fill="black", width=2)
        if kind == "crossing":
            pen.line(((272, 108), (273, 228)), fill="black", width=2)
        stream = BytesIO()
        image.save(stream, "PNG")
        with patch("diagramengine.raster_reconstruction._read_words", return_value=[]):
            return observe_image(stream.getvalue())

    def test_recovers_an_open_curve_between_flat_observed_faces(self):
        for reverse in (False, True):
            with self.subTest(reverse=reverse):
                evidence, proposal = self.fixture(reverse=reverse)
                edge, = proposal["connections"]
                stroke, = evidence["strokes"]
                regions = [n["id"] for n in proposal["nodes"]]
                self.assertEqual([edge["source"], edge["target"]], regions[::-1] if reverse else regions)
                self.assertEqual(stroke["arrowhead_geometry"]["shape"], "open_v")
                self.assertEqual(stroke["proposal_connection"], edge["id"])
                self.assertEqual(edge["arrowhead"], "arrow")
                self.assertGreater(len(edge["waypoints"]), 4)
                self.assertEqual(edge["waypoints"], (stroke["path"][1:-1][::-1] if reverse else
                                                    stroke["path"][1:-1]))
                diagram = reconstruct(proposal)
                self.assertEqual(diagram["edges"][0]["EdgeParams"]["arrowhead"], "arrow")
                self.assertEqual(diagram["edges"][0]["EdgeParams"]["waypoints"], edge["waypoints"])

    def test_does_not_infer_an_edge_for_a_diamond_or_ambiguous_route(self):
        for kind in ("diamond", "headless", "tip_gap", "shaft_gap", "crossing"):
            with self.subTest(kind=kind):
                _, proposal = self.fixture(kind)
                self.assertEqual(proposal["connections"], [])

    def test_hollow_outline_preserves_direction_and_reports_rendering_approximation(self):
        evidence, proposal = self.fixture("hollow", reverse=True)
        stroke, = evidence["strokes"]
        edge, = proposal["connections"]
        self.assertEqual(stroke["arrowhead_geometry"]["shape"], "hollow_triangle")
        self.assertEqual(stroke["ends"][0]["region"], edge["target"])
        self.assertEqual(edge["arrowhead"], "arrow")
        self.assertIn("approximated", edge["uncertainty"])
