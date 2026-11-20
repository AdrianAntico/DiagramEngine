"""Local illumination and small outline breaks in photographed reference review."""

from hashlib import sha256
from importlib.util import find_spec
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, skipUnless
from unittest.mock import patch

from diagramengine import ReconstructRaster
from diagramengine.image_review import review_image
from diagramengine.raster_reconstruction import observe_image


@skipUnless(find_spec("PIL") and find_spec("numpy"), "Offline raster needs Pillow and NumPy")
class RasterPhotoTest(TestCase):
    @staticmethod
    def image():
        import numpy as np
        from PIL import Image, ImageDraw

        y, x = np.ogrid[:260, :560]
        light = (210 - 60 * x / 560 - 45 * y / 260 + 24 * (x / 560) ** 2).astype("uint8")
        image = Image.fromarray(light).convert("RGB")
        pen = ImageDraw.Draw(image)
        pen.polygon(((36, 55), (150, 45), (157, 119), (40, 128)), outline="#3d3833", width=2)
        pen.line(((221, 48), (338, 53), (334, 126), (219, 120)), fill="#3d3833", width=2)
        pen.line(((219, 120), (219, 105)), fill="#3d3833", width=2)
        pen.line(((219, 102), (221, 48)), fill="#3d3833", width=2)
        pen.line(((404, 54), (529, 48), (535, 123), (407, 132), (406, 103)), fill="#3d3833", width=2)
        stream = BytesIO()
        image.save(stream, format="PNG")
        return stream.getvalue()

    def test_geometry_source_binding_and_refusal_of_unsupported_connection(self):
        photo = self.image()
        with patch("diagramengine.raster_reconstruction._read_words", return_value=[]):
            with self.assertRaisesRegex(ValueError, "consistent dark field"):
                observe_image(photo)
            report, proposal = observe_image(photo, normalize_lighting=True)
            first, second = proposal["nodes"]
            self.assertEqual([node["shape"] for node in (first, second)], ["polygon", "polygon"])
            candidate = {**proposal, "nodes": [{**first, "label": "Needs a human reading"}, second], "connections": [
                {"id": "unobserved", "source": first["id"], "target": second["id"], "direction": "directed"}
            ]}
            review = review_image(photo, candidate, normalize_lighting=True)
        self.assertEqual(report["reference"],
                         {"sha256": sha256(photo).hexdigest(), "width": 560, "height": 260, "format": "PNG"})
        self.assertEqual(report["analysis"]["coordinate_space"], "source_pixels")
        left, right = sorted(report["regions"], key=lambda region: region["bounds"][0])
        self.assertNotIn("outline_preparation", left)
        self.assertEqual(right["outline_preparation"], "bounded_gap_closure")
        self.assertLess(right["bounds"][0], 230)
        self.assertEqual(report, review["observations"])
        self.assertIn("no_supported_stroke_observed", {item["code"] for item in review["findings"]})
        self.assertIn("label_not_verified_by_local_ocr", {item["code"] for item in review["findings"]})
        self.assertEqual(review["candidate"], candidate)
        self.assertEqual(review["grounded_proposal"]["connections"], [])

    def test_native_receipt_records_normalization_and_rejects_nonboolean_values(self):
        photo = self.image()
        with TemporaryDirectory() as folder, patch("diagramengine.raster_reconstruction._read_words", return_value=[]):
            path = Path(folder) / "photo.png"
            path.write_bytes(photo)
            result = ReconstructRaster(path, normalize_lighting=True)
            with self.assertRaisesRegex(ValueError, "must be a boolean"):
                ReconstructRaster(path, normalize_lighting="yes")
        reconstruction = result["document"]["metadata"]["reconstruction"]
        self.assertEqual(reconstruction["reference"], result["observations"]["reference"])
        self.assertEqual(reconstruction["analysis"], result["observations"]["analysis"])
        self.assertEqual(len(result["document"]["nodes"]), 2)
        self.assertEqual(result["document"]["edges"], [])
