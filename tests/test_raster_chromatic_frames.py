"""Verify that bright colored rails contribute only measured group geometry."""

from importlib.util import find_spec
from io import BytesIO
from unittest import TestCase, skipUnless
from unittest.mock import patch

from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct


@skipUnless(find_spec("PIL") and find_spec("numpy"), "Offline raster needs Pillow and NumPy")
class RasterChromaticFrames(TestCase):
    @staticmethod
    def fixture(kind):
        from PIL import Image, ImageDraw

        image = Image.new("RGB", (430, 270), "white")
        pen = ImageDraw.Draw(image)
        pen.rectangle((16, 10, 405, 255), fill="#fdf3ff", outline="#edb8fd")
        left, top, right, bottom = frame = (36, 43, 215, 228)
        pen.rectangle(frame, fill="#effaf9")
        color = "#98e9e0"
        pen.line((left, top, right, top), fill=color)
        pen.line((left, bottom, right, bottom), fill=color)
        pen.line((left, top, left, bottom), fill=color)
        if kind != "open":
            pen.line((right, top, right, bottom), fill="#ffc091" if kind == "mixed" else color)
        pen.rectangle((237, 43, 382, 229), fill="#fff8ef", outline="#ffc091")
        for leaf in ((59, 97, 191, 134), (59, 164, 191, 201),
                     (255, 97, 367, 134), (255, 164, 367, 201)):
            pen.rectangle(leaf, fill="white", outline="#26263d")
        pen.rectangle((121, 50, 127, 58), fill="black")
        pen.rectangle((130, 50, 135, 58), fill="black")
        stream = BytesIO()
        image.save(stream, "PNG")
        return stream.getvalue()

    def test_nested_rails_preserve_child_identity_and_keep_title_reviewable(self):
        raw = self.fixture("closed")
        page_text = [{"text": "82", "x": 121, "y": 50, "w": 14, "h": 9, "line": 0}]
        with (patch("diagramengine.raster_reconstruction._read_words", return_value=page_text),
              patch("diagramengine.raster_chromatic_frames._read_tesseract_rows", return_value=[("B2", 93)])):
            observed, draft = observe_image(raw)
        groups_by_bounds = {tuple(node[field] for field in ("x", "y")): node
                            for node in draft["nodes"] if node["shape"] == "group"}
        self.assertEqual(set(groups_by_bounds), {(16, 10), (36, 43), (237, 43)})
        top = groups_by_bounds[(16, 10)]
        for position in ((36, 43), (237, 43)):
            group = groups_by_bounds[position]
            self.assertEqual(group["parent"], top["id"])
            record = next(row for row in observed["regions"] if row["id"] == group["id"])
            if position == (36, 43):
                self.assertEqual(group["label"], "B2")
                self.assertEqual(record["outline_preparation"], "chromatic_frame_rails")
                self.assertEqual(record["group_title"]["page_text"], "82")
                self.assertEqual(record["group_title"]["bounds"], [121, 50, 15, 9])
            self.assertEqual(sum(node.get("parent") == group["id"] for node in draft["nodes"]), 2)
        self.assertFalse(draft["connections"])
        native = reconstruct(draft)
        self.assertEqual(len(native["nodes"]), 7)
        self.assertFalse(native["edges"])

    def test_incomplete_or_different_hue_walls_do_not_enclose_children(self):
        for kind in ("open", "mixed"):
            with self.subTest(kind=kind):
                with patch("diagramengine.raster_reconstruction._read_words", return_value=[]):
                    _, draft = observe_image(self.fixture(kind))
                self.assertFalse(any(node["shape"] == "group" and node["x"] == 36 for node in draft["nodes"]))
                leaves = [node for node in draft["nodes"] if node["x"] == 59]
                self.assertEqual([node.get("parent") for node in leaves], ["node-16-10"] * 2)
