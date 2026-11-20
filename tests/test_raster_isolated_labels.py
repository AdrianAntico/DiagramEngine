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

    def test_digit_recovery_requires_agreement_and_preserves_only_source_ink(self):
        from PIL import Image, ImageDraw, ImageFont

        image = Image.new("RGB", (760, 134), "white")
        pen = ImageDraw.Draw(image)
        for center in (65, 190, 315, 440, 565, 690):
            pen.ellipse((center - 43, 24, center + 43, 110), outline="black", width=2)
            pen.rectangle((center - 7, 53, center + 7, 81), fill="black")
        # A detached mark makes the last oval an unsafe single-glyph crop.
        pen.rectangle((705, 61, 708, 66), fill="black")
        stream = BytesIO()
        image.save(stream, format="PNG")

        def word(text, x, y, w, h, line):
            return {"text": text, "x": x, "y": y, "w": w, "h": h, "line": line}

        readings = []
        for row, left, right in ((0, "5", "5"), (1, "3", "8"), (2, "1", "1"), (3, "8 LABEL", "8")):
            for column, (glyph, helper) in enumerate(((left, "LABEL"), (right, "COPY"))):
                x, y, line = column * 245 + 16, row * 70 + 14, row * 2 + column
                readings.append(word(glyph, x, y, 18, 36, line))
                if glyph != "8 LABEL":
                    readings.append(word(helper, x + 38, y + 2, 110, 35, line))
        font = ImageFont.load_default()
        with patch("PIL.ImageFont.truetype", return_value=font), patch(
                "diagramengine.raster_reconstruction._read_words",
                side_effect=[[word("11", 56, 53, 18, 29, 7), word("Caption", 40, 5, 52, 12, 10)],
                             [], readings]) as read:
            observed, proposal = observe_image(stream.getvalue())
        self.assertEqual(read.call_count, 3)
        self.assertEqual(read.call_args.args[0].size, (490, 280))
        self.assertEqual([node["label"] for node in proposal["nodes"]], ["11", "5", "", "", "", ""])
        self.assertEqual(proposal["connections"], [])
        self.assertEqual(observed["text"][2], {
            "text": "5", "bounds": [183, 53, 15, 29], "line": 11,
            "region": proposal["nodes"][1]["id"], "ocr_preparation": "isolated_digit_context",
        })

        for first_pass in ([], [word("B", 56, 53, 18, 29, 7)]):
            with self.subTest(first_pass=first_pass), patch(
                    "diagramengine.raster_reconstruction._read_words", side_effect=[first_pass, []]) as read:
                observed, proposal = observe_image(stream.getvalue())
                self.assertEqual(read.call_count, 2)
                self.assertTrue(all(not node["label"] for node in proposal["nodes"][1:]))
