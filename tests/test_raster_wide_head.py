"""Large attached arrowheads must remain distinguishable from perpendicular crossings."""

from importlib.util import find_spec
from io import BytesIO
from unittest import TestCase, skipUnless
from unittest.mock import patch

from diagramengine.raster_reconstruction import observe_image


@skipUnless(find_spec("PIL") and find_spec("numpy"), "Offline raster needs Pillow and NumPy")
class RasterWideHead(TestCase):
    @staticmethod
    def read(kind):
        from PIL import Image, ImageDraw

        image = Image.new("RGB", (650, 250), "white")
        pen = ImageDraw.Draw(image)
        for bounds in ((45, 78, 175, 170), (470, 78, 600, 170)):
            pen.rectangle(bounds, outline="black", width=2)
        pen.line(((174, 124), (435, 124)), fill="black", width=3)
        if kind == "asymmetric":
            pen.polygon(((425, 112), (470, 124), (425, 150)), fill="black")
        else:
            pen.polygon(((425, 104), (470, 124), (425, 144)), fill="black")
        if kind == "crossing":
            pen.line(((330, 55), (330, 195)), fill="black", width=3)
        raster = BytesIO()
        image.save(raster, format="PNG")
        with patch("diagramengine.raster_reconstruction._read_words", return_value=[]):
            return observe_image(raster.getvalue())

    def test_wide_symmetric_attached_head_preserves_direction(self):
        evidence, proposal = self.read("strong")
        arrow, = proposal["connections"]
        source, target = proposal["nodes"]
        self.assertEqual((arrow["source"], arrow["target"]), (source["id"], target["id"]))
        self.assertEqual(arrow["direction"], "directed")
        stroke, = evidence["strokes"]
        self.assertEqual(stroke["proposal_connection"], arrow["id"])
        self.assertGreater(stroke["arrowhead_lengths"][1], 36)
        self.assertNotIn("tip_contact", stroke)

    def test_does_not_hide_a_separate_crossing_or_an_asymmetric_shape(self):
        for kind in ("crossing", "asymmetric"):
            with self.subTest(kind=kind):
                evidence, proposal = self.read(kind)
                self.assertEqual(len(proposal["nodes"]), 2)
                self.assertEqual(proposal["connections"], [])
                self.assertFalse(any(stroke["proposal_connection"] for stroke in evidence["strokes"]))
