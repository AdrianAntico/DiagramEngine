"""Verify that visible caption plates can explain one interrupted route."""

import importlib.util
from io import BytesIO
import unittest
from unittest.mock import patch

from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct


WORDS = [
    {"text": "Requires", "x": 352, "y": 65, "w": 75, "h": 17, "line": 1},
    {"text": "review", "x": 432, "y": 65, "w": 51, "h": 17, "line": 1},
]


def fixture(*, plate=True, right_color="#154f73", right_y=72, arrow=True,
            through_crossing=False, caption_rules=False):
    from PIL import Image, ImageDraw

    background = "#f4f7fb"
    image = Image.new("RGB", (840, 150), background)
    draw = ImageDraw.Draw(image)
    for box in ((40, 40, 204, 104), (630, 40, 794, 104)):
        draw.rectangle(box, fill="#eef7ff", outline="#29465b", width=3)
    draw.line((204, 72, 345, 72), fill="#154f73", width=3)
    draw.line((488, right_y, 630, right_y), fill=right_color, width=3)
    if arrow:
        draw.polygon([(630, right_y), (613, right_y - 9), (613, right_y + 9)], fill=right_color)
    if plate:
        draw.rounded_rectangle((345, 56, 488, 88), radius=6, fill="#ffffff", outline="#dfe7ef")
    if through_crossing:
        draw.line((270, 52, 270, 91), fill="#154f73", width=3)
    if caption_rules:
        for y in (69, 75):
            draw.line((352, y, 482, y), fill="#ffffff")
    draw.text((352, 65), "Requires review", fill="#152d40")
    output = BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


@unittest.skipUnless(importlib.util.find_spec("PIL") and importlib.util.find_spec("numpy"),
                     "Raster interpretation needs Pillow and NumPy")
class RasterCaptionRoutes(unittest.TestCase):
    def observe(self, words=WORDS, **options):
        with patch("diagramengine.raster_reconstruction._read_words", return_value=words):
            return observe_image(fixture(**options))

    def test_visible_plate_yields_an_editable_caption_and_exact_attached_route(self):
        observations, proposal = self.observe()
        edge, = proposal["connections"]
        self.assertEqual((edge["source"], edge["target"], edge["direction"]),
                         ("node-40-40", "node-630-40", "directed"))
        self.assertEqual((edge["routing"], edge["width"], edge["color"], edge["label"]),
                         ("straight", 3, "#154f73", "Requires review"))
        self.assertEqual(edge["source_anchor"], {"side": "right", "offset": 0.5})
        self.assertEqual(edge["target_anchor"], {"side": "left", "offset": 0.5})
        self.assertIn("Review", edge["uncertainty"])
        stroke, = observations["strokes"]
        self.assertEqual(stroke["path"], [[205, 72], [629, 72]])
        self.assertEqual(stroke["caption"]["text"], edge["label"])
        self.assertEqual(stroke["caption"]["occluded_x"], [345, 489])
        self.assertEqual(reconstruct(proposal)["edges"][0]["label"], edge["label"])

    def test_short_caption_requires_a_visible_plate_interior(self):
        short_words = [{**word, "y": 70, "h": 5} for word in WORDS]
        observed, proposal = self.observe(words=short_words, plate=False, caption_rules=True)
        self.assertEqual(len(proposal["nodes"]), 2)
        self.assertEqual(proposal["connections"], [])
        self.assertFalse(any("caption" in stroke for stroke in observed["strokes"]))

    def test_abstains_without_matching_stroke_or_independent_caption_evidence(self):
        for options in ({"plate": False}, {"right_color": "#aa452b"}, {"right_y": 74},
                        {"arrow": False}, {"words": []}, {"through_crossing": True}):
            with self.subTest(options=options):
                observations, proposal = self.observe(**options)
                self.assertEqual(len(proposal["nodes"]), 2)
                self.assertEqual(proposal["connections"], [])
                self.assertFalse(any("caption" in stroke for stroke in observations["strokes"]))


if __name__ == "__main__":
    unittest.main()
