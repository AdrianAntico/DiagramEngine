"""Recover repeated painted dashes without inferring direction from style."""

from hashlib import sha256
from importlib.util import find_spec
from io import BytesIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, skipUnless
from unittest.mock import patch

from diagramengine import Code, ReconstructRaster
from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct
from diagramengine.vision import main as vision_main


@skipUnless(find_spec("PIL") and find_spec("numpy"), "Offline raster needs Pillow and NumPy")
class RasterDashedRoutes(TestCase):
    @staticmethod
    def raster(kind="forward", rotation=None):
        from PIL import Image, ImageDraw

        image = Image.new("RGB", (655, 255), "white")
        pen = ImageDraw.Draw(image)
        for bounds in ((25, 90, 160, 170), (500, 90, 630, 170)):
            pen.rectangle(bounds, outline="#263c55", width=2)
        for start in range(160, 496, 18):
            if kind == "irregular" and start == 286:
                continue
            pen.line((start, 130, min(start + 10, 499), 130), fill="#2364a2", width=3)
        if kind == "headless":
            pen.line((486, 130, 500, 130), fill="#2364a2", width=3)
        else:
            tip = 497 if kind == "detached" else 500
            color = "#a22741" if kind == "different paint" else "#2364a2"
            pen.polygon(((484, 121), (tip, 130), (484, 139)), fill=color)
        if kind == "both":
            pen.polygon(((160, 130), (178, 121), (178, 139)), fill="#2364a2")
        if kind == "crossing":
            pen.line((315, 106, 315, 155), fill="#2364a2", width=2)
        if rotation:
            image = image.transpose(getattr(Image.Transpose, rotation))
        raster = BytesIO()
        image.save(raster, format="PNG")
        return raster.getvalue()

    @classmethod
    def read(cls, kind="forward", rotation=None):
        with patch("diagramengine.raster_reconstruction._read_words", return_value=[]):
            return observe_image(cls.raster(kind, rotation))

    def test_recovers_direction_ports_style_and_replay_in_both_axes(self):
        for rotation, axis, sides in (
                (None, "horizontal", ("right", "left")),
                ("FLIP_LEFT_RIGHT", "horizontal", ("left", "right")),
                ("ROTATE_270", "vertical", ("bottom", "top"))):
            with self.subTest(rotation=rotation):
                evidence, proposal = self.read(rotation=rotation)
                stroke, = evidence["strokes"]
                edge, = proposal["connections"]
                self.assertEqual(stroke["axis"], axis)
                self.assertEqual(stroke["proposal_connection"], edge["id"])
                self.assertEqual(len(stroke["dash_pattern"]["painted_runs"]), 19)
                self.assertEqual(edge["color"], "#2364a2")
                self.assertEqual(edge["direction"], "directed")
                self.assertEqual(edge["dash"], "dashed")
                self.assertIn("Review", edge["uncertainty"])
                self.assertEqual((edge["source_anchor"]["side"], edge["target_anchor"]["side"]), sides)
                document = reconstruct(proposal)
                saved, = document["edges"]
                self.assertEqual(saved["EdgeStyleParams"]["dash"], "dashed")
                self.assertEqual((saved["source"], saved["target"]), (edge["source"], edge["target"]))
                namespace = {}
                exec(Code(document, mode="complete"), namespace)
                self.assertEqual(namespace["diagram"]["edges"], document["edges"])

    def test_links_two_painted_heads_as_one_bidirectional_edge(self):
        _, proposal = self.read("both")
        edge, = proposal["connections"]
        self.assertEqual(edge["direction"], "bidirectional")

    def test_unprepared_studio_preview_retains_reference_on_native_variants_and_source(self):
        data = self.raster()
        with TemporaryDirectory() as folder, patch("diagramengine.raster_reconstruction._read_words", return_value=[]):
            image = Path(folder) / "reference.png"
            output = Path(folder) / "preview.json"
            image.write_bytes(data)
            with patch("sys.argv", ["vision", "preview", str(image), str(output), "--provider", "raster"]):
                vision_main()
            native = ReconstructRaster(image)["document"]
            preview = json.loads(output.read_bytes())
        self.assertNotIn("observations", preview)
        self.assertEqual(preview["faithful"]["diagram"], native)
        for key in ("faithful", "redesign"):
            variant = preview[key]
            expected = {"sha256": sha256(data).hexdigest(), "width": 655, "height": 255, "format": "PNG"}
            self.assertEqual(variant["diagram"]["metadata"]["reconstruction"]["reference"], expected)
            generated = {}
            exec(variant["source"], generated)
            self.assertEqual(generated["diagram"], variant["diagram"])

    def test_withholds_disconnected_heads_inconsistent_paint_and_crossings(self):
        for kind in ("headless", "irregular", "detached", "different paint", "crossing"):
            with self.subTest(kind=kind):
                _, proposal = self.read(kind)
                self.assertEqual(len(proposal["nodes"]), 2)
                self.assertEqual(proposal["connections"], [])
