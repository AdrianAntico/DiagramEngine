"""Regression coverage for isolated small raster labels and source coordinates."""

from importlib.util import find_spec
from io import BytesIO
from unittest import TestCase, skipUnless
from unittest.mock import patch

from diagramengine.raster_reconstruction import observe_image


@skipUnless(find_spec("PIL") and find_spec("numpy"), "Offline raster needs Pillow and NumPy")
class RasterIsolatedLabels(TestCase):
    def test_reading_stays_inside_source_region_and_does_not_rewrite_existing_ocr(self):
        from PIL import Image, ImageDraw

        image = Image.new("RGB", (525, 160), "white")
        pen = ImageDraw.Draw(image)
        for left in (20, 150, 280, 410):
            pen.rectangle((left, 40, left + 90, 120), outline="#000000", width=2)
            pen.rectangle((left + 42, 76, left + 46, 85), fill="#000000")
        # The third label has a mark outside the enlargement crop. Reading a
        # small area in isolation would drop part of the supplied text.
        pen.rectangle((293, 77, 296, 84), fill="#000000")
        stream = BytesIO()
        image.save(stream, format="PNG")

        observed = [{"text": "Original", "x": 187, "y": 76, "w": 38, "h": 11, "line": 0}]
        enlarged = [
            {"text": "A", "x": 92, "y": 75, "w": 8, "h": 12, "line": 0},
            {"text": "B", "x": 300, "y": 75, "w": 8, "h": 12, "line": 0},
            {"text": "Across cells", "x": 90, "y": 78, "w": 220, "h": 10, "line": 1},
        ]
        with patch("diagramengine.raster_reconstruction._read_words", side_effect=[observed, enlarged]) as read:
            observations, proposal = observe_image(stream.getvalue())
        self.assertEqual(read.call_count, 2)
        self.assertEqual([node["label"] for node in proposal["nodes"]], ["A", "Original", "", "B"])
        self.assertEqual(proposal["connections"], [])
        self.assertEqual(observations["strokes"], [])
        words = {word["text"]: word for word in observations["text"]}
        self.assertEqual(set(words), {"A", "B", "Original"})
        self.assertNotIn("ocr_preparation", words["Original"])
        for label, node in zip(("A", "B"), (proposal["nodes"][0], proposal["nodes"][3])):
            word = words[label]
            self.assertEqual(word["ocr_preparation"], "isolated_region_scale")
            self.assertEqual(word["region"], node["id"])
            x, y, w, h = word["bounds"]
            self.assertLess(node["x"], x)
            self.assertLess(x + w, node["x"] + node["width"])
            self.assertLess(node["y"], y)
            self.assertLess(y + h, node["y"] + node["height"])
