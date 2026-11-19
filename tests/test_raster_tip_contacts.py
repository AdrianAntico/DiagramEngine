"""Raster tip contacts require visible, unique evidence."""

from importlib.util import find_spec
from io import BytesIO
from unittest import TestCase, skipUnless
from unittest.mock import patch

from diagramengine.raster_reconstruction import observe_image


def fixture(change=None):
    from PIL import Image, ImageDraw

    backing = (244, 247, 250)
    foreground = (36, 86, 116)
    image = Image.new("RGB", (558, 190), backing)
    pen = ImageDraw.Draw(image)
    pen.rectangle((50, 41, 192, 135), outline="#253d55", width=3)
    pen.rectangle((366, 39, 516, 135), outline="#253d55", width=3)
    if change == "competing target":
        pen.rectangle((366, 52, 479, 149), outline="#253d55", width=3)
    pen.line((192, 90, 364, 90), fill=foreground, width=3)
    if change != "headless":
        pen.polygon(((339, 82), (364, 90), (339, 98)), fill=foreground)
    at_tip = (182, 199, 210)
    if change == "empty tip":
        at_tip = backing
    elif change == "unrelated color":
        at_tip = (140, 205, 146)
    elif change == "interior break":
        pen.line((311, 87, 311, 93), fill=backing)
    elif change == "unseparated crossing":
        pen.line((286, 67, 286, 122), fill=foreground, width=2)
    image.putpixel((365, 90), at_tip)
    return image


@skipUnless(find_spec("PIL") and find_spec("numpy"), "Offline raster needs Pillow and NumPy")
class RasterTipContacts(TestCase):
    @staticmethod
    def read(image):
        stream = BytesIO()
        image.save(stream, format="PNG")
        with patch("diagramengine.raster_reconstruction._read_words", return_value=[]):
            return observe_image(stream.getvalue())

    def test_one_threshold_weak_pixel_preserves_direction_in_both_approaches(self):
        from PIL import Image

        original = fixture()
        for image, start, end, side in (
            (original, 0, 1, "left"),
            (original.transpose(Image.Transpose.FLIP_LEFT_RIGHT), 1, 0, "right"),
        ):
            with self.subTest(side=side):
                evidence, proposal = self.read(image)
                self.assertEqual(len(proposal["nodes"]), 2)
                self.assertEqual(len(proposal["connections"]), 1)
                connection = proposal["connections"][0]
                positions = sorted(proposal["nodes"], key=lambda node: node["x"])
                self.assertEqual(connection["source"], positions[start]["id"])
                self.assertEqual(connection["target"], positions[end]["id"])
                self.assertEqual(connection["direction"], "directed")
                self.assertEqual(connection["target_anchor"]["side"], side)
                contact = next(s["tip_contact"] for s in evidence["strokes"] if s.get("tip_contact"))
                self.assertEqual(contact["pixels"], 1)

    def test_refuses_unpainted_disconnected_headless_and_competing_contacts(self):
        for change in ("empty tip", "unrelated color", "interior break", "headless",
                       "competing target", "unseparated crossing"):
            with self.subTest(change=change):
                evidence, proposal = self.read(fixture(change))
                self.assertEqual(len(proposal["nodes"]), 3 if change == "competing target" else 2)
                self.assertEqual(proposal["connections"], [])
                self.assertFalse(any("tip_contact" in s for s in evidence["strokes"]))
