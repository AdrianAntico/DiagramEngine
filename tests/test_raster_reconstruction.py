"""Raster-only fixtures for DiagramEngine's optional offline interpreter."""

import importlib.util
import os
import tempfile
import unittest
from pathlib import Path

from diagramengine import Open, Save
from diagramengine.raster_reconstruction import interpret_image
from diagramengine.reconstruction import reconstruct


def raster_fixture(path, labels=True):
    from PIL import Image, ImageDraw, ImageFont

    image = Image.new("RGB", (810, 388), "#f8fafc")
    draw = ImageDraw.Draw(image)
    nodes = {
        "Intake": (48, 74, 228, 144),
        "Review": (340, 74, 520, 144),
        "Approve": (340, 240, 520, 310),
        "Archive": (48, 240, 228, 310),
        "Reference": (602, 74, 780, 144),
    }
    draw.rectangle((290, 28, 570, 350), fill="#eef2ff", outline="#373050", width=2)
    font = ImageFont.truetype(Path(os.environ.get("SystemRoot", "C:/Windows")) / "Fonts/arial.ttf", 26) if labels else None
    for label, (x, y, right, bottom) in nodes.items():
        draw.rectangle((x, y, right, bottom), fill="#cbe4fb", outline="#22364b", width=3)
        if font:
            draw.text(((x + right) // 2, (y + bottom) // 2), label, fill="#102a43", font=font, anchor="mm")
    for tail, point, head in [
        ((228, 109), (340, 109), [(328, 101), (328, 117)]),
        ((430, 144), (430, 240), [(422, 228), (438, 228)]),
        ((340, 275), (228, 275), [(240, 267), (240, 283)]),
    ]:
        draw.line((tail, point), fill="#16263a", width=2)
        draw.polygon([point, *head], fill="#16263a")
    # Plain parallel lines are not arrowheads, even with nearby ink on both sides.
    for y in (104, 109, 113):
        draw.line(((520, y), (602, y)), fill="#16263a", width=2)
    image.save(path)
    return nodes


@unittest.skipUnless(importlib.util.find_spec("PIL") and importlib.util.find_spec("numpy"),
                     "Offline raster interpretation needs Pillow and NumPy")
class RasterReconstruction(unittest.TestCase):
    def test_infers_rectangles_groups_and_arrow_directions_from_pixels(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / "workflow.png"
            raster_fixture(path, labels=False)
            result = interpret_image(path)
            self.assertEqual(len(result["nodes"]), 6)
            nodes = {node["id"]: node for node in result["nodes"]}
            self.assertEqual(nodes["node-290-28"]["shape"], "group")
            self.assertEqual(nodes["node-340-74"]["parent"], "node-290-28")
            self.assertEqual(nodes["node-340-74"]["fill"], "#cbe4fb")
            self.assertEqual(nodes["node-340-74"]["label"], "")
            self.assertIn("uncertainty", nodes["node-340-74"])
            self.assertEqual({(e["source"], e["target"], e["source_anchor"]["side"],
                              e["target_anchor"]["side"]) for e in result["connections"]}, {
                ("node-48-74", "node-340-74", "right", "left"),
                ("node-340-74", "node-340-240", "bottom", "top"),
                ("node-340-240", "node-48-240", "left", "right"),
            })
            faithful = reconstruct(result, "faithful")
            redesigned = reconstruct(result, "redesign")
            self.assertEqual([n["id"] for n in faithful["nodes"]], [n["id"] for n in redesigned["nodes"]])
            self.assertEqual([(e["id"], e["source"], e["target"]) for e in faithful["edges"]],
                             [(e["id"], e["source"], e["target"]) for e in redesigned["edges"]])
            self.assertNotEqual([n["NodeParams"] for n in faithful["nodes"]],
                                [n["NodeParams"] for n in redesigned["nodes"]])
            saved = Path(root) / "diagram.json"
            Save(faithful, saved)
            self.assertEqual(Open(saved), faithful)

    @unittest.skipUnless(os.name == "nt" and os.environ.get("DIAGRAMENGINE_TEST_WINDOWS_OCR") == "1",
                         "Requires an installed Windows OCR language")
    def test_installed_windows_ocr_reads_in_box_labels(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / "workflow.png"
            expected = raster_fixture(path)
            result = interpret_image(path)
            self.assertEqual({node["label"] for node in result["nodes"] if node["shape"] != "group"},
                             set(expected))
            self.assertTrue(all(node["uncertainty"] for node in result["nodes"]))

    def test_refuses_unsupported_inputs_without_inventing_shapes(self):
        from PIL import Image

        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / "blank.png"
            Image.new("RGB", (180, 160), "white").save(path)
            with self.assertRaisesRegex(ValueError, "No supported rectangular or elliptical outlines"):
                interpret_image(path)
            Image.new("RGB", (180, 160), "black").save(path)
            with self.assertRaisesRegex(ValueError, "light screenshot background"):
                interpret_image(path)


if __name__ == "__main__":
    unittest.main()
