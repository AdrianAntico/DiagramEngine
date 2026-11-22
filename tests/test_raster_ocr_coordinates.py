"""WinRT OCR words remain attached to their original pixels after deskewing."""

from unittest import TestCase

from diagramengine.raster_ocr import _source_word_bounds


class RasterOCRCoordinates(TestCase):
    def test_horizontal_words_keep_exact_bounds(self):
        words = [{"text": "Design", "x": 45, "y": 61, "w": 20, "h": 10, "line": 1}]
        for angle in (None, 0):
            with self.subTest(angle=angle):
                self.assertEqual(_source_word_bounds({"words": words, "angle": angle}, 240, 140), words)

    def test_signed_rotation_uses_each_images_own_center(self):
        words = [{"text": "Design", "x": 50, "y": 60, "w": 20, "h": 10, "line": 1}]
        for angle, bounds in ((90, (120, 0, 10, 20)), (-90, (110, 120, 10, 20))):
            with self.subTest(angle=angle):
                word, = _source_word_bounds({"words": words, "angle": angle}, 240, 140)
                self.assertEqual((word["text"], word["line"]), ("Design", 1))
                self.assertEqual(tuple(round(word[key], 10) for key in ("x", "y", "w", "h")), bounds)
        self.assertEqual(words[0]["y"], 60)

    def test_rotated_box_tracks_glyph_extent_and_clips_to_image(self):
        words = [{"text": "North", "x": 14, "y": 0, "w": 20, "h": 10, "line": 0},
                 {"text": "South", "x": 32, "y": 17, "w": 40, "h": 10, "line": 1}]
        north, south = _source_word_bounds({"words": words, "angle": 8}, 160, 100)
        self.assertEqual(north["y"], 0)
        self.assertGreater(north["h"], 0)
        self.assertLess(north["h"], 10)
        self.assertGreater(south["x"], words[1]["x"])
        self.assertLess(south["y"], words[1]["y"])
        self.assertGreater(south["h"], 10)
