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

    @staticmethod
    def joined_caption_marks(mark, rotate):
        import numpy as np
        from PIL import Image, ImageDraw

        image = Image.new("L", (180, 170), 255)
        pen = ImageDraw.Draw(image)
        boxes = [(21, 10, 118, 55), (63, 123, 151, 165)]
        for box in boxes:
            pen.rectangle(box, outline=0)
        tip, tail = np.array((68, 55)), np.array((99, 123))
        direction = (tail - tip) / np.linalg.norm(tail - tip)
        normal = np.array((-direction[1], direction[0]))

        def pixel(along, across=0):
            return tuple(np.rint(tip + direction * along + normal * across).astype(int))

        wings = [pixel(11, -5), pixel(11, 5)]
        if mark == "diamond":
            pen.line((pixel(0), pixel(6, 5), pixel(11), pixel(6, -5), pixel(0)), fill=0)
        elif mark == "glyph":
            x, y = pixel(7)
            pen.ellipse((x - 4, y - 6, x + 4, y + 4), outline=0)
            pen.line((pixel(0), pixel(2)), fill=0)
        else:
            point = pixel(3 if mark == "tip_gap" else 0)
            pen.line((wings[0], point, wings[1]), fill=0)
            if mark != "open":
                pen.line(wings, fill=0)
            if mark == "filled":
                pen.polygon((wings[0], point, wings[1]), fill=0)
            pen.line((wings[0], pixel(13, -8), pixel(10, -11)), fill=0)
        pen.line((pixel(16 if mark == "shaft_gap" else 11), tuple(tail)), fill=0)
        if mark == "branch":
            pen.line((pixel(20), pixel(23, -11)), fill=0)
        if rotate:
            image = image.transpose(Image.Transpose.ROTATE_90)
            boxes = [(top, 179 - right, bottom, 179 - left) for left, top, right, bottom in boxes]
        return image, boxes

    def test_hollow_cavity_keeps_direction_when_other_paint_touches_the_head(self):
        for rotate in (False, True):
            with self.subTest(rotate=rotate):
                image, boxes = self.joined_caption_marks("sealed", rotate)
                stream = BytesIO()
                image.save(stream, "PNG")
                with patch("diagramengine.raster_reconstruction._read_words", return_value=[]):
                    observations, proposal = observe_image(stream.getvalue())
                desired = [item for item in observations["strokes"]
                           if item.get("head_preparation") == "sealed_cavity_and_narrow_shaft"]
                stroke, = desired
                edge, = proposal["connections"]
                self.assertEqual(edge["id"], stroke["proposal_connection"])
                label_to_id = {tuple(region["bounds"][:2]): region["id"] for region in observations["regions"]}
                self.assertEqual((edge["source"], edge["target"]),
                                 (label_to_id[boxes[1][:2]], label_to_id[boxes[0][:2]]))
                self.assertEqual(stroke["arrowhead_geometry"]["shape"], "hollow_triangle")
                self.assertEqual(edge["arrowhead"], "arrow")
                self.assertEqual(reconstruct(proposal)["edges"][0]["EdgeParams"]["arrowhead"], "arrow")

    def test_joined_paint_does_not_resolve_gaps_glyphs_or_other_markers(self):
        import numpy as np
        from diagramengine.raster_obscured_head import recover_obscured_head
        from diagramengine.raster_reconstruction import _runs
        from diagramengine.raster_routes import _components, outside_shapes

        def runs(row):
            return _runs(row, np)

        for mark in ("diamond", "glyph", "open", "filled", "branch", "tip_gap", "shaft_gap"):
            for rotate in (False, True):
                with self.subTest(mark=mark, rotate=rotate):
                    image, boxes = self.joined_caption_marks(mark, rotate)
                    ink = np.asarray(image) < 155
                    free = outside_shapes(ink, boxes, set(), np)
                    for component in _components((runs(row) for row in free), diagonal=True):
                        points = np.array([(x, y) for y, start, stop in component for x in range(start, stop)])
                        self.assertIsNone(recover_obscured_head(points, boxes, range(2), set(), ink, np, runs))
