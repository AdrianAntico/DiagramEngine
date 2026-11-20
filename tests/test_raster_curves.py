"""Cover observed curves and refuse an unpainted, crossed or ambiguous route."""

from importlib.util import find_spec
from io import BytesIO
import math
from unittest import TestCase, skipUnless
from unittest.mock import patch

from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct


@skipUnless(find_spec("PIL") and find_spec("numpy"), "Offline raster needs Pillow and NumPy")
class RasterCurvedOvals(TestCase):
    @staticmethod
    def fixture(kind="curved", reverse=False, *, wide_head=False):
        from PIL import Image, ImageDraw

        image = Image.new("RGB", (550, 310), "white")
        pen = ImageDraw.Draw(image)
        for center in (84, 465):
            pen.ellipse((center - 51, 133 - 40, center + 51, 133 + 40), outline="black", width=3)
        start, end = 134, 415
        chord = end - start
        x_range = range(end, start - 1, -1) if reverse else range(start, end + 1)

        def position(x):
            t = (x-start) / chord
            if kind == "compound":
                return (x, round(133 + 18 * math.sin(2 * math.pi * t)))
            return (x, round(133 + 4 * 19 * t * (1 - t)))

        points = [position(x) for x in x_range]
        if kind == "gap":
            points = points[:-15]
        if kind == "shaft_gap":
            pen.line(points[0:115], "black", width=3)
            pen.line(points[139:], "black", width=3)
        else:
            pen.line(points, "black", width=3)
        if kind != "headless":
            tip_x, tip_y = points[-1]
            base_x, base_y = points[-36] if wide_head else points[-24]
            dx, dy = tip_x - base_x, tip_y - base_y
            ratio = (17 if wide_head else 13) / math.hypot(dx, dy)
            head = [(round(base_x - dy*ratio), round(base_y + dx*ratio)), (tip_x, tip_y),
                    (round(base_x + dy*ratio), round(base_y - dx*ratio))]
            pen.polygon(head, outline="black", width=2, fill=None if kind == "hollow" else "black")
        if kind == "crossing":
            pen.line(((265, 104), (270, 212)), "black", width=3)
        stream = BytesIO()
        image.save(stream, format="PNG")
        with patch("diagramengine.raster_reconstruction._read_words", return_value=[]):
            return observe_image(stream.getvalue())

    def test_waypoints_follow_the_observed_bend_in_each_direction(self):
        for reverse in (False, True):
            with self.subTest(reverse=reverse):
                evidence, proposal = self.fixture(reverse=reverse)
                connection, = proposal["connections"]
                record, = evidence["strokes"]
                endpoints = [region["id"] for region in evidence["regions"]]
                if reverse:
                    endpoints.reverse()
                self.assertEqual([connection["source"], connection["target"]], endpoints)
                self.assertEqual(record["axis"], "curved")
                self.assertEqual(connection["routing"], "straight")
                self.assertTrue(connection["waypoints"])
                self.assertGreater(max(y for _, y in connection["waypoints"]), 146)
                curve_between = record["path"][1:-1]
                self.assertEqual(connection["waypoints"], curve_between[::-1] if reverse else curve_between)
                diagram = reconstruct(proposal)
                self.assertEqual(diagram["edges"][0]["EdgeParams"]["waypoints"], connection["waypoints"])

    def test_disconnected_or_ambiguous_ink_does_not_mint_a_relationship(self):
        for kind in ("gap", "shaft_gap", "headless", "hollow", "crossing", "compound"):
            with self.subTest(kind=kind):
                evidence, proposal = self.fixture(kind)
                self.assertEqual(len(evidence["regions"]), 2)
                self.assertEqual(proposal["connections"], [])

    def test_wide_head_axis_is_measured_separately_without_bridging_or_guessing(self):
        for reverse in (False, True):
            with self.subTest(reverse=reverse):
                evidence, proposal = self.fixture(reverse=reverse, wide_head=True)
                connection, = proposal["connections"]
                stroke, = evidence["strokes"]
                regions = [node["id"] for node in proposal["nodes"]]
                self.assertEqual([connection["source"], connection["target"]],
                                 regions[::-1] if reverse else regions)
                self.assertEqual(stroke["head_preparation"], "separate_taper_axis")
                self.assertEqual(stroke["proposal_connection"], connection["id"])
                self.assertIn("separate axes", connection["uncertainty"])
        for kind in ("gap", "shaft_gap", "hollow", "crossing", "compound"):
            with self.subTest(kind=kind):
                evidence, proposal = self.fixture(kind, wide_head=True)
                self.assertEqual(len(evidence["regions"]), 2)
                self.assertEqual(proposal["connections"], [])
