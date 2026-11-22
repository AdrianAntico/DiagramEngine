"""Record crop evidence stays separate from page OCR and supports native review."""

from io import BytesIO
import os
from pathlib import Path
import unittest
from unittest.mock import patch

import numpy as np
from PIL import Image, ImageDraw

from diagramengine.image_review import review_image
from diagramengine.raster_reconstruction import observe_image, _runs
from diagramengine.raster_record_text import _header_badge, _review_row, faint_record_frames
from diagramengine.reconstruction import reconstruct


class RasterRecordText(unittest.TestCase):
    def test_per_band_rows_replace_only_overlapping_page_readings(self):
        image = Image.new("RGB", (200, 165), "white")
        pen = ImageDraw.Draw(image)
        pen.rectangle((20, 20, 171, 142), outline="black")
        for y in (55, 104):
            pen.line((20, y, 171, y), fill="black")
        # Bounded glyph marks avoid a platform font dependency.
        for top in (29, 69, 115):
            for x in (37, 45, 53, 61):
                pen.rectangle((x, top, x + 4, top + 8), fill="black")
        pen.line((38, 93, 44, 93), fill="black")
        stream = BytesIO()
        image.save(stream, format="PNG")
        page = [{"text": "l0", "x": 37, "y": 29, "w": 28, "h": 9, "line": 0},
                {"text": "Read", "x": 37, "y": 115, "w": 28, "h": 9, "line": 1}]
        windows = ["I/O", "I/O", "read rate", "read rate", "Read", "Read"]
        with (patch("diagramengine.raster_reconstruction._read_words", return_value=page),
              patch("diagramengine.raster_record_text._read_windows_rows", return_value=windows),
              patch("diagramengine.raster_record_text._read_tesseract_rows", return_value=None)):
            observations, draft = observe_image(stream.getvalue())
            record = observations["regions"][0]["record_text"]
            self.assertEqual(draft["nodes"][0]["label"], "I/O\nread rate\nRead")
            self.assertGreaterEqual(draft["nodes"][0]["font_size"], 11)
            self.assertEqual(record["bands"][0]["text"], "l0")
            self.assertEqual(record["bands"][0]["draft_text"], "I/O")
            self.assertEqual(record["crop_rows"][0]["bounds"], [37, 29, 29, 9])
            self.assertEqual(record["crop_rows"][1]["selected"], "read rate")
            self.assertEqual(record["crop_rows"][2]["status"], "unresolved")
            self.assertIn("glyph height", record["crop_rows"][2]["reason"])
            self.assertEqual([w["text"] for w in observations["text"]], ["l0", "Read"])
            candidate = {**draft, "nodes": [{**draft["nodes"][0], "label": "I/O",
                         "content": {"kind": "uml-class", "details": "read rate", "footer": "Read"}}]}
            findings = {item["code"] for item in review_image(stream.getvalue(), candidate)["findings"]}
            self.assertIn("record_has_unresolved_crop_rows", findings)
            self.assertNotIn("compartment_text_differs_from_local_ocr", findings)

    def test_opt_in_compact_title_uses_the_measured_single_line(self):
        image = Image.new("RGB", (88, 60), "white")
        pen = ImageDraw.Draw(image)
        pen.rectangle((20, 15, 62, 42), outline="black")
        for x in (26, 32, 38, 44, 50):
            pen.rectangle((x, 23, x + 1, 30), fill="black")
        stream = BytesIO()
        image.save(stream, format="PNG")
        enlarged = [{"text": "Conft", "x": 52, "y": 46, "w": 56, "h": 16, "line": 0}]
        with (patch.dict(os.environ, {"DIAGRAMENGINE_TESSDATA": "test"}),
              patch("diagramengine.raster_reconstruction._read_words", return_value=enlarged),
              patch("diagramengine.raster_record_text._read_windows_rows", return_value=["Conft", "Confq"]),
              patch("diagramengine.raster_record_text._read_tesseract_rows", return_value=[("Config", 93)])):
            observed, draft = observe_image(stream.getvalue())
        native, = draft["nodes"]
        region, = observed["regions"]
        self.assertEqual(native["label"], "Config")
        self.assertIn("compact title", native["uncertainty"])
        self.assertEqual(region["compact_title_rows"][0]["selected"], "Config")
        self.assertEqual(observed["text"][0]["text"], "Conft")

    def test_small_chromatic_card_uses_agreeing_rows_and_retains_alternatives(self):
        image = Image.new("RGB", (530, 260), "#10151f")
        pen = ImageDraw.Draw(image)
        pen.rectangle((255, 90, 440, 170), outline="#9bbcd3", width=3)
        pen.rectangle((35, 90, 188, 170), outline="#25496b", width=3)
        for top in (109, 130, 150):
            for x in (85, 92, 99, 106):
                pen.rectangle((x, top, x + 3, top + 6), fill="#eceff4")
        stream = BytesIO()
        image.save(stream, format="PNG")
        windows = ["Job queue", "Job queue", "Pending", "Pending", "Read", "Reed"]
        with (patch("diagramengine.raster_reconstruction._read_words", return_value=[]),
              patch("diagramengine.raster_record_text._read_windows_rows", return_value=windows),
              patch("diagramengine.raster_record_text._read_tesseract_rows", return_value=None)):
            observations, draft = observe_image(stream.getvalue())
        region, = [r for r in observations["regions"] if r.get("outline_preparation") == "local_chromatic_rim"]
        card, = [n for n in draft["nodes"] if n["id"] == region["id"]]
        self.assertEqual(card["label"], "Job queue\nPending")
        self.assertEqual(next(n["label"] for n in reconstruct(draft)["nodes"] if n["id"] == card["id"]), card["label"])
        self.assertEqual(region["compact_title_rows"][2]["status"], "unresolved")
        self.assertEqual([a["text"] for a in region["compact_title_rows"][2]["alternatives"]], ["Read", "Reed"])
        self.assertEqual(draft["connections"], [])

    def test_disagreeing_low_confidence_reading_abstains(self):
        row = {}
        _review_row(row, ["10", "10"], ("I/O", 72), ["10"])
        self.assertNotIn("selected", row)
        self.assertEqual(row["status"], "unresolved")
        self.assertEqual(row["reason"], "local OCR engines disagree")
        self.assertEqual([a["text"] for a in row["alternatives"]], ["10", "10", "I/O"])

    def test_thin_antialiased_record_rails_require_both_ends(self):
        gray = np.full((96, 160), 250, dtype=np.uint8)
        gray[7:89, (8, 145)] = 165
        gray[(6, 89), 9:145] = 165
        gray[(34, 57), 8:146] = 165
        self.assertEqual(faint_record_frames(gray, _runs, np), {(8, 6, 145, 89): [(34, 34), (57, 57)]})
        gray[66:76, 8] = 250
        self.assertEqual(faint_record_frames(gray, _runs, np), {})

    def test_clear_and_faint_records_keep_their_own_rules_and_links(self):
        reference = (Path(__file__).parent / "fixtures" / "reconstruction-benchmark" /
                     "specimen-inventory-scan.png")
        observed, draft = observe_image(reference.read_bytes(), read_text=False)
        regions = {region["id"]: region for region in observed["regions"]}
        self.assertEqual(set(regions), {"node-29-102", "node-330-102", "node-639-102",
                                       "node-29-308", "node-330-308", "node-639-308"})
        self.assertEqual(
            {region["id"] for region in regions.values()
             if region.get("outline_preparation") == "faint_record_rails"},
            {"node-29-102", "node-330-102", "node-29-308"})
        self.assertTrue(all(len(region["horizontal_rules"]) == 1 for region in regions.values()))
        links = {(edge["source"], edge["target"], edge["direction"]): edge["id"]
                 for edge in draft["connections"]}
        self.assertEqual(set(links), {
            ("node-29-102", "node-330-102", "directed"),
            ("node-330-102", "node-639-102", "directed"),
            ("node-29-308", "node-330-308", "directed"),
            ("node-330-308", "node-639-308", "directed"),
        })
        self.assertEqual(links["node-330-308", "node-639-308", "directed"], "connection-1")

    def test_colored_round_header_symbol_has_its_own_bounds(self):
        image = Image.new("RGB", (70, 27), "white")
        pen = ImageDraw.Draw(image)
        pen.ellipse((4, 2, 25, 23), fill="#9acba8", outline="black")
        pen.rectangle((33, 9, 39, 19), fill="black")
        pixels = np.asarray(image)
        mask = np.asarray(image.convert("L")) < 168
        self.assertEqual(_header_badge(pixels, mask, np), (4, 26, 2, 22))
        neutral = np.asarray(image.convert("L").convert("RGB"))
        self.assertIsNone(_header_badge(neutral, mask, np))


if __name__ == "__main__":
    unittest.main()
