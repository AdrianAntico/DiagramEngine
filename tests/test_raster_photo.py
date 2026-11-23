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

    def test_gap_closure_keeps_a_separately_observed_field_inside_a_frame(self):
        from PIL import Image, ImageDraw

        image = Image.new("RGB", (440, 320), "#eeeae2")
        pen = ImageDraw.Draw(image)
        pen.rectangle((52, 34, 379, 279), outline="#292521", width=2)
        # A short break in the left side of an independent inner outline.
        pen.line([(111, 148), (112, 178), (259, 183), (261, 107), (109, 102), (111, 144)],
                 fill="#292521", width=2)
        # These strokes meet the frame and cannot provide an independent field.
        pen.line([(379, 194), (410, 194), (410, 251), (379, 251)], fill="#292521", width=2)
        buffer = BytesIO()
        image.save(buffer, format="PNG")
        pixels = buffer.getvalue()
        observations, proposal = observe_image(pixels, normalize_lighting=True, read_text=False)
        repaired, = [region for region in observations["regions"] if region.get("outline_preparation") ==
                     "bounded_gap_closure"]
        self.assertAlmostEqual(repaired["bounds"][0], 109, delta=3)
        self.assertAlmostEqual(repaired["bounds"][1], 102, delta=3)
        self.assertAlmostEqual(repaired["bounds"][2], 152, delta=5)
        self.assertAlmostEqual(repaired["bounds"][3], 81, delta=5)
        self.assertEqual(proposal["connections"], [])
        self.assertFalse(any(region.get("outline_preparation") == "bounded_gap_closure"
                             for region in observe_image(pixels, read_text=False)[0]["regions"]))

    def test_large_photo_retains_reference_identity_and_uses_same_feedback_frame(self):
        from PIL import Image

        from diagramengine.reconstruction_optimizer import _working_rgb

        buffer = BytesIO()
        with Image.open(BytesIO(self.image())) as compact:
            compact.resize((4096, 1900), Image.Resampling.LANCZOS).save(buffer, format="JPEG", quality=95)
        photo = buffer.getvalue()
        with TemporaryDirectory() as folder, patch("diagramengine.raster_reconstruction._read_words", return_value=[]):
            path = Path(folder) / "large.jpg"
            path.write_bytes(photo)
            with self.assertRaisesRegex(ValueError, "at most 4 million"):
                ReconstructRaster(path)
            result = ReconstructRaster(path, normalize_lighting=True)
        evidence = result["observations"]
        self.assertEqual(evidence["reference"],
                         {"sha256": sha256(photo).hexdigest(), "width": 4096, "height": 1900, "format": "JPEG"})
        frame = evidence["rectification"]
        self.assertEqual(frame["method"], "bounded_photo_resize")
        self.assertEqual(frame["source_corners"], [[0, 0], [4096, 0], [4096, 1900], [0, 1900]])
        self.assertEqual((frame["width"], frame["height"]), (1200, 556))
        self.assertEqual(result["source_scene"]["coordinate_frame"]["space"], "rectified_pixels")
        self.assertEqual(result["document"]["metadata"]["reconstruction"]["rectification"], frame)
        working = _working_rgb(photo, None, True)
        self.assertEqual(working.shape, (556, 1200, 3))
        self.assertEqual(sha256(working.tobytes()).hexdigest(), evidence["analysis"]["working_rgb_sha256"])
