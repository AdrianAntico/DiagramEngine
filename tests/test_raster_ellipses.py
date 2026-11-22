
"""Geometry boundaries for the offline reader's closed ellipse support."""

from importlib.util import find_spec
from io import BytesIO
from unittest import TestCase, skipUnless
from unittest.mock import patch

from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct


@skipUnless(find_spec("PIL") and find_spec("numpy"), "Offline raster needs Pillow and NumPy")
class RasterEllipses(TestCase):
    @staticmethod
    def read(image, words=()):
        stream = BytesIO()
        image.save(stream, format="PNG")
        with patch("diagramengine.raster_reconstruction._read_words", return_value=list(words)):
            return observe_image(stream.getvalue())

    def test_preserves_cardinal_contact_while_withholding_off_center_contact(self):
        from PIL import Image, ImageDraw

        raster = Image.new("RGB", (488, 308), "#f8fafc")
        pen = ImageDraw.Draw(raster)
        for y in (96, 217):
            pen.line((176, y, 300, y), fill="#203d52", width=3)
            pen.polygon([(284, y - 8), (300, y), (284, y + 8)], fill="#203d52")
        for top, bottom in ((56, 136), (188, 268)):
            pen.ellipse((34, top, 193, bottom), fill="#daefe7", outline="#274356", width=3)
            pen.rectangle((300, top, 446, bottom), fill="#e0edf4", outline="#274356", width=3)
        observations, proposal = self.read(raster)
        self.assertEqual([node["shape"] for node in proposal["nodes"]],
                         ["ellipse", "rectangle", "ellipse", "rectangle"])
        self.assertEqual([node["fill"] for node in proposal["nodes"] if node["shape"] == "ellipse"],
                         ["#daefe7", "#daefe7"])
        self.assertEqual(sum(region.get("shape") == "ellipse" for region in observations["regions"]), 2)
        self.assertEqual(len(proposal["connections"]), 1)
        edge = proposal["connections"][0]
        self.assertEqual(edge["source"], proposal["nodes"][0]["id"])
        self.assertEqual(edge["target"], proposal["nodes"][1]["id"])
        self.assertEqual(edge["source_anchor"], {"side": "right", "offset": 0.5})
        self.assertEqual(edge["direction"], "directed")
        diagram = reconstruct(proposal, "faithful")
        self.assertEqual(diagram["nodes"][0]["NodeParams"]["shape"], "ellipse")
        self.assertEqual(diagram["nodes"][0]["ports"][0]["id"], diagram["edges"][0]["EdgeParams"]["source_port"])

    def test_preserves_vertical_contact_at_top_of_ellipse(self):
        from PIL import Image, ImageDraw

        raster = Image.new("RGB", (220, 338), "#f8fafc")
        pen = ImageDraw.Draw(raster)
        pen.line((110, 85, 110, 207), fill="#203d52", width=3)
        pen.polygon([(102, 191), (110, 207), (118, 191)], fill="#203d52")
        pen.rectangle((38, 36, 182, 88), fill="#e0edf4", outline="#274356", width=3)
        pen.ellipse((30, 207, 190, 289), fill="#daefe7", outline="#274356", width=3)
        _, proposal = self.read(raster)
        self.assertEqual([node["shape"] for node in proposal["nodes"]], ["rectangle", "ellipse"])
        self.assertEqual(len(proposal["connections"]), 1)
        edge = proposal["connections"][0]
        self.assertEqual(edge["source"], proposal["nodes"][0]["id"])
        self.assertEqual(edge["target"], proposal["nodes"][1]["id"])
        self.assertEqual(edge["target_anchor"], {"side": "top", "offset": 0.5})

    def test_abstains_at_gaps_capsules_and_rotated_curves(self):
        from PIL import Image, ImageDraw

        raster = Image.new("RGB", (510, 305), "#ffffff")
        pen = ImageDraw.Draw(raster)
        pen.arc((40, 28, 181, 110), 15, 335, fill="#152c40", width=3)
        pen.rounded_rectangle((260, 28, 447, 110), radius=40, outline="#152c40", width=3)
        oval = Image.new("RGB", (180, 95), "#ffffff")
        ImageDraw.Draw(oval).ellipse((10, 10, 169, 84), outline="#152c40", width=3)
        raster.paste(oval.rotate(23, expand=True, fillcolor="#ffffff"), (10, 130))
        with self.assertRaisesRegex(ValueError, "No supported closed outlines"):
            self.read(raster)

    def test_deskewed_word_boxes_preserve_editable_ellipse_typography(self):
        import numpy as np
        from PIL import Image, ImageDraw, ImageFont

        image = Image.new("RGB", (360, 215), "#fffdf4")
        pen = ImageDraw.Draw(image)
        words = []
        shapes = (((30, 42, 130, 96), "Archived"), ((162, 38, 321, 106), "Synthesis scheduled"))
        for box, label in shapes:
            a, b, c, d = box
            x, y = ((a + c) // 2, (b + d) // 2)
            font = ImageFont.load_default(size=15)
            pen.ellipse(box, fill="#f4eee8", outline="#192e48", width=2)
            pen.text((x, y), label, fill="#192e48", anchor="mm", font=font)
            left, top, right, bottom = pen.textbbox((x, y), label, anchor="mm", font=font)
            words.append({"text": label, "x": left - 1, "y": top - 3, "w": right - left + 2,
                          "h": bottom - top + 6, "line": len(words), "deskewed": True})
        observations, proposal = self.read(image, words)
        document = reconstruct(proposal)
        self.assertEqual([node["label"] for node in document["nodes"]], [label for _, label in shapes[::-1]])
        for geometry in proposal["nodes"]:
            _, source = next(pair for pair in shapes if pair[1] == geometry["label"])
            word = next(word for word in observations["text"] if word["text"] == source)
            x, y, w, h = word["bounds"]
            pix = np.asarray(image)[y:y+h, x:x+w]
            dark_rows = np.flatnonzero((pix.max(axis=2) < 100).any(axis=1))
            self.assertEqual(word["glyph_height"], int(np.ptp(dark_rows)) + 1)
            self.assertLess(word["glyph_height"], h)
            self.assertLessEqual(geometry["font_size"] * .77, word["glyph_height"] + .05)
        for node in document["nodes"]:
            frame = node["NodeParams"]
            original, _ = next(pair for pair in shapes if pair[1] == node["label"])
            self.assertEqual((frame["x"], frame["y"], frame["width"], frame["height"]),
                             (*original[:2], original[2] - original[0], original[3] - original[1]))
