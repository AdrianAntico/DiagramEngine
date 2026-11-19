"""Perspective preparation keeps image evidence in a declared coordinate space."""

import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from hashlib import sha256
from pathlib import Path

from diagramengine import Open, Save
from diagramengine.image_review import review_image
from diagramengine.reconstruction import reconstruct


@unittest.skipUnless(importlib.util.find_spec("PIL") and importlib.util.find_spec("numpy"),
                     "Image rectification needs Pillow and NumPy")
class ImageRectification(unittest.TestCase):
    def setUp(self):
        from PIL import Image, ImageDraw

        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.folder = Path(temporary.name)
        self.path = self.folder / "projective-board.jpg"
        self.boxes = [(42, 44, 161, 108), (248, 44, 391, 108), (248, 202, 391, 266), (487, 44, 617, 108)]

        # A specified camera-like projective mapping renders the original
        # coordinates onto an image. No detected coordinates feed the fixture.
        def camera(x, y):
            scale = 1 + 0.00017 * x + 0.00047 * y
            return 75 + (1.17 * x + 0.12 * y) / scale, 42 + (0.095 * x + 1.17 * y) / scale

        size = (850, 430)
        image = Image.new("RGB", tuple(2 * value for value in size), "#a0a1a1")
        draw = ImageDraw.Draw(image)

        def draw_polygon(points, color):
            draw.polygon([tuple(2 * value for value in camera(*point)) for point in points], fill=color)

        width, height = 660, 315
        corners = [(0, 0), (width, 0), (width, height), (0, height)]
        self.spec = {"corners": [list(camera(*point)) for point in corners], "width": width, "height": height}
        draw_polygon(corners, "#f6f5ed")
        for x, y, right, bottom in self.boxes:
            draw_polygon(((x, y), (right, y), (right, bottom), (x, bottom)), "#1738bb")
            draw_polygon(((x + 4, y + 4), (right - 4, y + 4), (right - 4, bottom - 4), (x + 4, bottom - 4)), "#eff2f9")
        draw_polygon(((160, 74), (250, 74), (250, 78), (160, 78)), "#1738bb")
        draw_polygon(((249, 76), (234, 65), (234, 87)), "#1738bb")
        draw_polygon(((315, 107), (319, 107), (319, 204), (315, 204)), "#1738bb")
        draw_polygon(((317, 203), (307, 189), (327, 189)), "#1738bb")
        draw_polygon(((390, 74), (488, 74), (488, 78), (390, 78)), "#1738bb")
        image.resize(size, Image.Resampling.LANCZOS).save(self.path, quality=86)
        self.data = self.path.read_bytes()
        self.candidate = {
            "title": "Unaudited board interpretation",
            "nodes": [{"id": f"b{i}", "label": "", "x": x, "y": y, "width": right - x, "height": bottom - y}
                      for i, (x, y, right, bottom) in enumerate(self.boxes)],
            "connections": [{"id": "guess", "source": "b1", "target": "b3", "direction": "directed"}],
        }

    def test_rectified_jpeg_recovers_known_relationships_and_preserves_source(self):
        with self.assertRaisesRegex(ValueError, "light screenshot background|No supported rectangular"):
            review_image(self.data, self.candidate)
        result = review_image(self.data, self.candidate, rectification=self.spec)
        observations = result["observations"]
        self.assertEqual(observations["reference"], {
            "width": 850, "height": 430, "format": "JPEG", "sha256": sha256(self.data).hexdigest(),
        })
        self.assertEqual(observations["rectification"]["source_corners"], self.spec["corners"])
        self.assertEqual(observations["rectification"]["coordinate_space"], "rectified_pixels")
        self.assertEqual(result["candidate"], self.candidate)
        self.assertEqual(self.path.read_bytes(), self.data)
        self.assertEqual(len(observations["regions"]), len(self.boxes))
        identities = {}
        for index, (x, y, right, bottom) in enumerate(self.boxes):
            matches = [r for r in observations["regions"]
                       if max(abs(a - b) for a, b in zip(r["bounds"], (x, y, right - x, bottom - y))) <= 6]
            self.assertEqual(len(matches), 1, (observations["regions"], (x, y)))
            identities[matches[0]["id"]] = index
        native = reconstruct(result["grounded_proposal"])
        self.assertEqual({(identities[e["source"]], identities[e["target"]]) for e in native["edges"]},
                         {(0, 1), (1, 2)})
        self.assertIn("stroke_direction_unresolved", {finding["code"] for finding in result["findings"]})
        path = self.folder / "reconstructed.json"
        Save(native, path)
        self.assertEqual(native, Open(path))
        self.assertTrue(json.dumps(result, allow_nan=False))

    def test_crossed_unbounded_and_outside_corners_refuse(self):
        first, second, third, fourth = self.spec["corners"]
        for invalid in (
            {**self.spec, "corners": [first, third, second, fourth]},
            {**self.spec, "width": 5000},
            {**self.spec, "corners": [[-1, 42], second, third, fourth]},
        ):
            with self.assertRaisesRegex(ValueError, "quadrilateral|pixels|corners"):
                review_image(self.data, self.candidate, rectification=invalid)

    def test_cli_carries_rectified_coordinates_and_optional_unquantified_episode(self):
        source = self.folder / "candidate.json"
        source.write_text(json.dumps(self.candidate), encoding="utf8")
        corners = self.folder / "corners.json"
        corners.write_text(json.dumps(self.spec), encoding="utf8")
        reviewed = self.folder / "reviewed.json"
        subprocess.run([sys.executable, "-m", "diagramengine.vision", "review", str(self.path), str(source),
                        str(reviewed), "--rectification", str(corners),
                        "--epistemic-as-of", "2026-01-20T17:00:00Z"],
                       check=True, timeout=45, capture_output=True)
        report = json.loads(reviewed.read_text(encoding="utf8"))
        previews = report["grounded_preview"]
        self.assertEqual(len(previews["faithful"]["diagram"]["edges"]), 2)
        self.assertEqual(len(previews["redesign"]["diagram"]["edges"]), 2)
        self.assertEqual(report["observations"]["reference"]["sha256"], sha256(self.data).hexdigest())
        episode = report["epistemic"]
        if episode["status"] == "reviewed":
            self.assertEqual(len(episode["episodes"]), 1)
            row = episode["episodes"][0]
            self.assertEqual(row["evidence_available"][0]["payload"]["rectification"],
                             report["observations"]["rectification"])
            self.assertTrue(all(value["belief_status"] == "unquantified" for value in row["hypotheses"]))
        else:
            self.assertIn(episode["status"], ("owner_unavailable", "unquantified_hypothesis_unavailable"))


if __name__ == "__main__":
    unittest.main()
