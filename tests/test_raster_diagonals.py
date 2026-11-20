"""Require continuous ink, one filled head and two unique oval contacts."""

from importlib.util import find_spec
from io import BytesIO
import math
from unittest import TestCase, skipUnless
from unittest.mock import patch

from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct


@skipUnless(find_spec("PIL") and find_spec("numpy"), "Offline raster needs Pillow and NumPy")
class RasterDiagonalOvals(TestCase):
    @staticmethod
    def fixture(kind, reverse=False, *, tip_inset=0):
        from PIL import Image, ImageDraw

        image = Image.new("RGB", (535, 392), "white")
        drawing = ImageDraw.Draw(image)
        radius_x, radius_y = 59, 42
        centers = ((100, 87), (406, 309))
        if reverse:
            centers = centers[::-1]
        for x, y in centers:
            drawing.ellipse((x - radius_x, y - radius_y, x + radius_x, y + radius_y), outline="black", width=3)

        x, y = centers[0]
        dx, dy = centers[1][0] - x, centers[1][1] - y
        length = math.hypot(dx, dy)
        dx, dy = dx / length, dy / length
        reach = 1 / math.hypot(dx / radius_x, dy / radius_y)

        def point(distance, offset=0):
            return (round(x + distance * dx - offset * dy), round(y + distance * dy + offset * dx))

        start, end = reach - 1, length - reach + 1 + tip_inset
        if kind == "gap":
            end -= 16
        base = end - 30
        drawing.line((point(start), point(base + 1)), fill="black", width=4)
        if kind == "headless":
            drawing.line((point(base), point(end)), fill="black", width=4)
        elif kind == "hollow":
            drawing.polygon((point(base, -13), point(end), point(base, 13)), outline="black", width=2)
        else:
            drawing.polygon((point(base, -13), point(end), point(base, 13)), fill="black")
        if kind == "crossing":
            middle = length / 2
            drawing.line((point(middle, -48), point(middle, 48)), fill="black", width=3)
        content = BytesIO()
        image.save(content, format="PNG")
        with patch("diagramengine.raster_reconstruction._read_words", return_value=[]):
            return observe_image(content.getvalue())

    def test_filled_head_and_named_port_at_each_observed_contact(self):
        for reverse in (False, True):
            with self.subTest(reverse=reverse):
                observations, proposal = self.fixture("arrow", reverse)
                route, = proposal["connections"]
                a, b = proposal["nodes"]
                self.assertEqual((route["source"], route["target"]),
                                 (b["id"], a["id"]) if reverse else (a["id"], b["id"]))
                self.assertEqual(route["routing"], "straight")
                self.assertNotIn("waypoints", route)
                stroke, = observations["strokes"]
                self.assertEqual(stroke["axis"], "diagonal")
                self.assertEqual([end["arrowhead"] for end in stroke["ends"]], [reverse, not reverse])
                self.assertEqual(stroke["proposal_connection"], route["id"])
                for point, end in zip(stroke["path"], stroke["ends"]):
                    box = next(region["bounds"] for region in observations["regions"] if region["id"] == end["region"])
                    x, y, w, h = box
                    self.assertAlmostEqual((2 * (point[0] - x) / w - 1) ** 2 + (2 * (point[1] - y) / h - 1) ** 2, 1)
                    self.assertNotEqual(end["anchor"]["offset"], .5)
                doc = reconstruct(proposal)
                edge, = doc["edges"]
                for role in ("source", "target"):
                    port_id = edge["EdgeParams"][role + "_port"]
                    native = next(node for node in doc["nodes"] if node["id"] == edge[role])
                    port = next(port for port in native["ports"] if port["id"] == port_id)
                    self.assertEqual({key: port[key] for key in ("side", "offset")}, route[role + "_anchor"])

    def test_does_not_claim_open_or_ambiguous_ends(self):
        for kind in ("gap", "headless", "hollow", "crossing"):
            with self.subTest(kind=kind):
                observations, proposal = self.fixture(kind)
                self.assertEqual(len(observations["regions"]), 2)
                self.assertEqual(proposal["connections"], [])

    def test_short_inward_notch_keeps_the_ellipse_under_review(self):
        observations, proposal = self.fixture("arrow", tip_inset=6)
        first, second = observations["regions"]
        self.assertEqual(first["shape"], "ellipse")
        self.assertNotIn("outline_preparation", first)
        self.assertEqual(second["shape"], "ellipse")
        self.assertEqual(second["outline_preparation"], "local_inward_notch")
        self.assertIn("short inward notch", proposal["nodes"][1]["uncertainty"])
        # A retained outline by itself cannot qualify an uncertain arrow.
        self.assertEqual(proposal["connections"], [])

        observations, proposal = self.fixture("arrow", tip_inset=12)
        self.assertEqual(observations["regions"], [first])
        self.assertEqual(proposal["connections"], [])
