"""Observed native contacts on low-resolution vector diagrams."""

from importlib.util import find_spec
from io import BytesIO
import math
from unittest import TestCase, skipUnless
from unittest.mock import patch

from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct


@skipUnless(find_spec("PIL") and find_spec("numpy"), "Offline raster needs Pillow and NumPy")
class RasterCompactPaths(TestCase):
    @staticmethod
    def observe(canvas):
        stream = BytesIO()
        canvas.save(stream, "PNG")
        with patch("diagramengine.raster_reconstruction._read_words", return_value=[]):
            return observe_image(stream.getvalue())

    def test_small_oval_and_oblique_markerless_contact(self):
        from PIL import Image, ImageDraw

        for detached in (False, True):
            with self.subTest(detached=detached):
                image = Image.new("RGB", (165, 177), "white")
                pen = ImageDraw.Draw(image)
                pen.ellipse((101, 19, 125, 43), outline="black", width=1)
                pen.rectangle((14, 106, 86, 157), outline="black", width=2)
                pen.line(((113, 43), (71, 99 if detached else 106)), fill="black", width=1)
                evidence, proposal = self.observe(image)
                circle = next(region for region in evidence["regions"] if region.get("shape") == "ellipse")
                self.assertLessEqual(max(abs(actual - expected) for actual, expected in
                                         zip(circle["bounds"], (101, 19, 24, 24))), 2)
                self.assertEqual(evidence["analysis"]["native_units_per_pixel"], 2)
                if detached:
                    self.assertEqual(proposal["connections"], [])
                    continue
                edge, = proposal["connections"]
                self.assertEqual((edge["direction"], edge["arrowhead"]), ("undirected", "none"))
                self.assertIn(circle["id"], (edge["source"], edge["target"]))
                stroke, = [item for item in evidence["strokes"] if item["proposal_connection"] == edge["id"]]
                self.assertEqual(stroke["terminal_geometry"], "markerless_at_both_contacts")
                self.assertEqual(reconstruct(proposal)["edges"][0]["EdgeParams"]["direction"], "undirected")

    def test_compact_badge_inside_an_independently_measured_frame(self):
        from PIL import Image, ImageDraw

        image = Image.new("RGB", (220, 135), "white")
        pen = ImageDraw.Draw(image)
        pen.polygon(((20, 26), (182, 20), (185, 101), (22, 107)), outline="black", width=1)
        pen.ellipse((34, 39, 57, 62), outline="black", fill="#cdebd2", width=2)
        evidence, proposal = self.observe(image)
        self.assertEqual(len(evidence["regions"]), 1)
        self.assertEqual(len(proposal["nodes"]), 1)

    def test_peripheral_badge_ink_is_reviewable_outside_the_leaf_label(self):
        from PIL import Image, ImageDraw

        image = Image.new("RGB", (230, 150), "white")
        pen = ImageDraw.Draw(image)
        pen.polygon(((20, 26), (182, 20), (185, 116), (22, 122)), outline="black", width=1)
        pen.ellipse((29, 34, 70, 75), outline="black", fill="#cdebd2", width=2)
        stream = BytesIO()
        image.save(stream, "PNG")
        words = [{"text": "C", "x": 45, "y": 47, "w": 8, "h": 11, "line": 0},
                 {"text": "Storage", "x": 82, "y": 46, "w": 38, "h": 11, "line": 0}]
        with patch("diagramengine.raster_reconstruction._read_words", return_value=words):
            evidence, proposal = observe_image(stream.getvalue())
        region, = evidence["regions"]
        node, = proposal["nodes"]
        self.assertEqual(node["label"], "Storage")
        self.assertEqual(region["interior_badges"][0]["text_readings"][0]["text"], "C")

    def test_source_pixel_text_bounds_remain_usable_by_routing(self):
        from PIL import Image, ImageDraw

        image = Image.new("RGB", (240, 185), "white")
        pen = ImageDraw.Draw(image)
        pen.rectangle((18, 100, 82, 149), outline="black", width=2)
        pen.rectangle((148, 100, 217, 149), outline="black", width=2)
        pen.ellipse((107, 18, 131, 42), outline="black")
        stream = BytesIO()
        image.save(stream, "PNG")
        enlarged_word = {"text": "Review", "x": 179, "y": 203, "w": 45, "h": 13, "line": 0}
        with patch("diagramengine.raster_reconstruction._read_words", return_value=[enlarged_word]):
            _, proposal = observe_image(stream.getvalue())
        self.assertEqual(len(proposal["nodes"]), 3)
        self.assertEqual(proposal["connections"], [])

    @staticmethod
    def dashed_reference(mode):
        from PIL import Image, ImageDraw

        scale = 4
        image = Image.new("RGB", (340 * scale, 265 * scale), "white")
        pen = ImageDraw.Draw(image)

        def point(x, y):
            return round(x * scale), round(y * scale)

        def stroke(points):
            pen.line([point(*p) for p in points], fill="black", width=7)

        pen.rectangle((point(18, 15), point(107, 64)), outline="black", width=2 * scale)
        pen.rectangle((point(81, 165), point(192, 228)), outline="black", width=2 * scale)
        path = [(72 + 70 * (1 - (1 - t) ** 2), 64 + 101 * t)
                for t in (i / 200 for i in range(201))]
        points = [path[0]]
        traveled = 0
        distances = [0]
        for p in path[1:]:
            if p != points[-1]:
                traveled += math.dist(p, points[-1])
                points.append(p)
                distances.append(traveled)
        for begin in range(0, round(traveled) - 21, 14):
            if mode == "broken" and 25 < begin < 64:
                continue
            span = [p for p, distance in zip(points, distances) if begin <= distance < begin + 8]
            stroke(span)
        tip = points[-1]
        if mode == "detached":
            tip = (tip[0], tip[1] - 6)
        if mode == "diamond":
            pen.polygon([point(*p) for p in (tip, (tip[0] - 7, tip[1] - 8), (tip[0], tip[1] - 19),
                                             (tip[0] + 7, tip[1] - 8))], fill="black")
        elif mode != "headless":
            stroke(((tip[0] - 8, tip[1] - 15), tip, (tip[0] + 8, tip[1] - 15)))
        if mode == "crossing":
            stroke(((93, 100), (111, 79)))
        return image.resize((340, 265), Image.Resampling.LANCZOS)

    def test_disconnected_dashes_and_attached_open_head(self):
        evidence, proposal = self.observe(self.dashed_reference("open"))
        edge, = proposal["connections"]
        stroke, = [item for item in evidence["strokes"] if item["proposal_connection"] == edge["id"]]
        self.assertEqual((edge["source"], edge["target"]), tuple(n["id"] for n in proposal["nodes"]))
        self.assertEqual((edge["direction"], edge["arrowhead"], edge["dash"]), ("directed", "arrow", "dashed"))
        self.assertGreaterEqual(stroke["dash_pattern"]["fragment_count"], 4)
        self.assertGreater(len(edge["waypoints"]), 2)
        native, = reconstruct(proposal)["edges"]
        self.assertEqual(native["EdgeStyleParams"]["dash"], "dashed")

    def test_refuses_fragment_chain_with_detached_or_unresolved_terminal(self):
        for mode in ("detached", "diamond", "headless", "broken", "crossing"):
            with self.subTest(mode=mode):
                _, proposal = self.observe(self.dashed_reference(mode))
                self.assertEqual(proposal["connections"], [])
