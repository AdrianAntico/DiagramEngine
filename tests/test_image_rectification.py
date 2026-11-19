"""Perspective preparation keeps image evidence in a declared coordinate space."""

import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from io import BytesIO
from hashlib import sha256
from pathlib import Path

from diagramengine import Open, Save
from diagramengine.image_review import review_image
from diagramengine.raster_reconstruction import confirmed_rectification, suggest_rectification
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

    def test_cli_confirms_only_a_matching_source_and_preserves_native_topology(self):
        frame_output = self.folder / "frame-report.json"
        subprocess.run([sys.executable, "-m", "diagramengine.vision", "frame", str(self.path), str(frame_output)],
                       check=True, timeout=15, capture_output=True)
        frame = json.loads(frame_output.read_text(encoding="utf8"))
        self.assertEqual(frame["status"], "proposed", frame)
        self.assertEqual(frame["reference"]["sha256"], sha256(self.data).hexdigest())
        self.assertNotIn("observations", frame)
        self.assertNotIn("diagram", frame)
        path = self.folder / "preview.json"
        command = [sys.executable, "-m", "diagramengine.vision", "preview", str(self.path), str(path),
                   "--provider", "raster", "--confirm-frame", str(frame_output)]
        subprocess.run(command, check=True, timeout=45, capture_output=True)
        report = json.loads(path.read_text(encoding="utf8"))
        self.assertEqual(report["confirmed_frame"], frame)
        self.assertEqual(report["observations"]["reference"], frame["reference"])
        self.assertEqual(report["observations"]["rectification"]["source_corners"], frame["candidate"]["corners"])
        chosen = self.folder / "chosen-size-preview.json"
        command[5] = str(chosen)
        subprocess.run(command + ["--frame-size", "660", "315"],
                       check=True, timeout=45, capture_output=True)
        report = json.loads(chosen.read_text(encoding="utf8"))
        self.assertEqual(report["confirmed_frame"], frame)
        observations = report["observations"]["rectification"]
        self.assertEqual((observations["width"], observations["height"]), (660, 315))
        self.assertEqual(observations["source_corners"], frame["candidate"]["corners"])
        identities = {}
        for index, (x, y, right, bottom) in enumerate(self.boxes):
            hits = [region for region in report["observations"]["regions"]
                    if max(abs(a - b) for a, b in zip(region["bounds"], (x, y, right - x, bottom - y))) <= 6]
            self.assertEqual(len(hits), 1)
            identities[hits[0]["id"]] = index
        headless = {
            tuple(identities[end["region"]] for end in stroke["ends"])
            for stroke in report["observations"]["strokes"] if stroke["proposal_connection"] is None
        }
        self.assertEqual(headless, {(1, 3)})
        for mode in ("faithful", "redesign"):
            diagram = report[mode]["diagram"]
            provenance = diagram["metadata"]["reconstruction"]
            self.assertEqual(provenance["reference"], frame["reference"])
            self.assertEqual(provenance["rectification"], observations)
            self.assertEqual(provenance["suggested_size"], {"width": 652, "height": 303})
            namespace = {}
            exec(report[mode]["source"], namespace)
            self.assertEqual(namespace["diagram"], diagram)
            self.assertEqual(len(diagram["nodes"]), 4)
            self.assertEqual({(identities[edge["source"]], identities[edge["target"]])
                              for edge in diagram["edges"]}, {(0, 1), (1, 2)})
            native_path = self.folder / f"{mode}.json"
            Save(diagram, native_path)
            self.assertEqual(Open(native_path), diagram)
        self.assertEqual(self.path.read_bytes(), self.data)
        changed = self.folder / "changed.jpg"
        changed.write_bytes(self.data + b"changed encoded bytes")
        refusal = self.folder / "refused.json"
        command[4:6] = [str(changed), str(refusal)]
        result = subprocess.run(command, timeout=15, capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("belongs to a different source image", result.stderr)
        self.assertFalse(refusal.exists())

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
        for variant in previews.values():
            provenance = variant["diagram"]["metadata"]["reconstruction"]
            self.assertEqual(provenance["reference"], report["observations"]["reference"])
            self.assertEqual(provenance["rectification"], report["observations"]["rectification"])
        episode = report["epistemic"]
        if episode["status"] == "reviewed":
            self.assertEqual(len(episode["episodes"]), 1)
            row = episode["episodes"][0]
            self.assertEqual(row["evidence_available"][0]["payload"]["rectification"],
                             report["observations"]["rectification"])
            self.assertTrue(all(value["belief_status"] == "unquantified" for value in row["hypotheses"]))
        else:
            self.assertIn(episode["status"], ("owner_unavailable", "unquantified_hypothesis_unavailable"))


@unittest.skipUnless(importlib.util.find_spec("PIL") and importlib.util.find_spec("numpy"),
                     "Image frame suggestions need Pillow and NumPy")
class FrameSuggestion(unittest.TestCase):
    @staticmethod
    def jpeg(shapes, *, inset=False):
        from PIL import Image, ImageDraw

        # High resolution drawing then JPEG encoding simulates an imperfect
        # edge without using any of the estimator's output as ground truth.
        size = (680, 400)
        image = Image.new("RGB", tuple(2 * value for value in size), "#676463")
        draw = ImageDraw.Draw(image)
        for shape in shapes:
            draw.polygon([(2 * x, 2 * y) for x, y in shape], fill="#ecebe3")
        if inset:
            draw.rectangle((490, 288, 620, 362), outline="#275c75", width=6)
            draw.line((620, 325, 798, 337), fill="#275c75", width=5)
        encoded = BytesIO()
        image.resize(size, Image.Resampling.LANCZOS).save(encoded, "JPEG", quality=81)
        return encoded.getvalue()

    def test_proposes_frames_for_three_independent_tilts(self):
        for expected in (
            [(107, 51), (588, 102), (530, 331), (58, 273)],
            [(58, 107), (469, 41), (520, 302), (89, 348)],
            [(160, 60), (459, 71), (558, 308), (65, 289)],
        ):
            with self.subTest(corners=expected):
                source = self.jpeg([expected], inset=True)
                report = suggest_rectification(source)
                self.assertEqual(report["status"], "proposed", report)
                self.assertEqual(report["reference"]["sha256"], sha256(source).hexdigest())
                candidate = confirmed_rectification(source, report)
                self.assertEqual(candidate, report["candidate"])
                for actual, declared in zip(candidate["corners"], expected):
                    self.assertLessEqual(max(abs(x - y) for x, y in zip(actual, declared)), 5)
                self.assertTrue(json.dumps(report, allow_nan=False))

    def test_refuses_clipped_competing_and_non_quadrilateral_regions(self):
        for shapes in (
            [[(0, 50), (575, 60), (525, 334), (0, 315)]],
            [[(75, 70), (330, 70), (330, 325), (75, 325)],
             [(340, 70), (595, 70), (595, 325), (340, 325)]],
            [[(65, 340), (340, 48), (615, 340)]],
        ):
            with self.subTest(shapes=shapes):
                data = self.jpeg(shapes)
                report = suggest_rectification(data)
                self.assertEqual(report["status"], "abstained", report)
                self.assertIsNone(report["candidate"])
                with self.assertRaisesRegex(ValueError, "no proposed frame"):
                    confirmed_rectification(data, report)


if __name__ == "__main__":
    unittest.main()
