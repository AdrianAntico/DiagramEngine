"""Tests for the optional raster evidence and image-candidate review boundary."""

import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from copy import deepcopy
from hashlib import sha256
from pathlib import Path

from diagramengine import Open, Save
from diagramengine.image_review import review_image
from diagramengine.raster_reconstruction import interpret_image
from diagramengine.reconstruction import reconstruct


@unittest.skipUnless(importlib.util.find_spec("PIL") and importlib.util.find_spec("numpy"),
                     "Image evidence review needs Pillow and NumPy")
class ImageReview(unittest.TestCase):
    def setUp(self):
        from PIL import Image, ImageDraw

        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.folder = Path(temporary.name)
        self.raster = self.folder / "relay.png"
        self.boxes = [(28, 38, 151, 105), (233, 38, 376, 105), (233, 188, 376, 255), (468, 38, 611, 105)]
        image = Image.new("RGB", (640, 280), "#f7f8fb")
        draw = ImageDraw.Draw(image)
        for box in self.boxes:
            draw.rectangle(box, fill="#e4f3ff", outline="#224252", width=3)
        draw.line(((151, 70), (233, 70)), "#224252", width=2)
        draw.polygon(((233, 70), (221, 62), (221, 78)), fill="#224252")
        draw.line(((288, 105), (288, 188)), "#224252", width=2)
        draw.polygon(((288, 188), (280, 176), (296, 176)), fill="#224252")
        draw.line(((376, 70), (468, 70)), "#224252", width=2)
        image.save(self.raster)
        self.ids = [7, "7", "archive", "adjacent"]
        self.candidate = {
            "title": "Candidate from another interpreter",
            "nodes": [
                {"id": identity, "label": "", "x": x, "y": y, "width": right - x, "height": bottom - y}
                for identity, (x, y, right, bottom) in zip(self.ids, self.boxes)
            ],
            "connections": [
                {"id": "route", "source": 7, "target": "7", "direction": "directed"},
                {"id": "reversed", "source": "archive", "target": "7", "direction": "directed"},
                {"id": "guessed", "source": "7", "target": "adjacent", "direction": "directed"},
            ],
        }

    def test_matched_reconstruction_recovers_arrow_and_withholds_guess(self):
        baseline = reconstruct(self.candidate)
        original = deepcopy(self.candidate)
        data = self.raster.read_bytes()
        report = review_image(data, self.candidate)
        self.assertEqual(self.candidate, original)
        self.assertEqual(report["candidate"], original)
        self.assertIsNot(report["candidate"], self.candidate)
        self.assertEqual(report["candidate_native_validation"], {"status": "valid"})
        self.assertEqual(report["observations"]["reference"], {
            "sha256": sha256(data).hexdigest(), "format": "PNG", "width": 640, "height": 280,
        })
        self.assertEqual({tuple(region["bounds"]) for region in report["observations"]["regions"]},
                         {(x, y, right - x, bottom - y) for x, y, right, bottom in self.boxes})
        arrows = report["observations"]["strokes"]
        self.assertEqual(len(arrows), 3)
        headless = next(stroke for stroke in arrows if stroke["proposal_connection"] is None)
        self.assertTrue(all(not end["arrowhead"] for end in headless["ends"]))
        codes = {(item["path"], item["code"]) for item in report["findings"]}
        self.assertIn(("/connections/0", "observed_relationship_matches"), codes)
        self.assertIn(("/connections/1", "relationship_differs_from_observation"), codes)
        self.assertIn(("/connections/2", "stroke_direction_unresolved"), codes)
        self.assertEqual(report["grounded_proposal"], interpret_image(self.raster))

        after = reconstruct(report["grounded_proposal"])
        # Regions are scan-ordered, so independently map their actual box coordinates.
        by_position = {tuple(r["bounds"][:2]): r["id"] for r in report["observations"]["regions"]}
        a, b, c, d = [by_position[box[:2]] for box in self.boxes]
        expected = {(a, b), (b, c)}
        ids = dict(zip(self.ids, (a, b, c, d)))
        before_pairs = {(ids[edge["source"]], ids[edge["target"]]) for edge in baseline["edges"]}
        after_pairs = {(edge["source"], edge["target"]) for edge in after["edges"]}
        self.assertEqual(len(before_pairs & expected), 1)
        self.assertEqual(len(before_pairs - expected), 2)
        self.assertEqual(after_pairs, expected)
        output = self.folder / "grounded.json"
        Save(after, output)
        self.assertEqual(Open(output), after)

    def test_schema_refusals_and_ambiguous_geometry_remain_visible(self):
        self.candidate["nodes"][0]["unexpected"] = True
        self.candidate["nodes"][1].update(x=28, y=38, width=123, height=67)
        self.candidate["nodes"][2]["y"] = 290
        report = review_image(self.raster.read_bytes(), self.candidate)
        self.assertEqual(report["candidate_native_validation"]["status"], "refused")
        self.assertIn("proposal.nodes[0]", report["candidate_native_validation"]["detail"])
        codes = {(item["path"], item["code"]) for item in report["findings"]}
        self.assertIn(("/nodes/0", "region_claimed_multiple_times"), codes)
        self.assertIn(("/nodes/1", "region_claimed_multiple_times"), codes)
        self.assertIn(("/nodes/2", "bounds_outside_image"), codes)
        self.assertIn(("/connections/0", "endpoint_evidence_unresolved"), codes)

    def test_detected_oval_reports_the_wrong_candidate_shape(self):
        from PIL import Image, ImageDraw

        image = Image.new("RGB", (410, 180), "#f8fafc")
        pen = ImageDraw.Draw(image)
        pen.ellipse((29, 42, 185, 122), fill="#daefe7", outline="#274356", width=3)
        pen.rectangle((246, 42, 370, 122), fill="#e0edf4", outline="#274356", width=3)
        image.save(self.raster)
        candidate = {"title":"Review outlines", "nodes":[
            {"id":"oval", "label":"", "x":29, "y":42, "width":156, "height":80},
            {"id":"box", "label":"", "x":246, "y":42, "width":124, "height":80},
        ], "connections":[]}
        before = deepcopy(candidate)
        report = review_image(self.raster.read_bytes(), candidate)
        differences = [finding for finding in report["findings"]
                       if finding["code"] == "shape_differs_from_observed_oval"]
        self.assertEqual([finding["path"] for finding in differences], ["/nodes/0/shape"])
        self.assertEqual(report["grounded_proposal"]["nodes"][0]["shape"], "ellipse")
        self.assertEqual(report["candidate"], before)
        self.assertEqual(candidate, before)
        candidate["nodes"][0]["shape"] = "ellipse"
        report = review_image(self.raster.read_bytes(), candidate)
        self.assertNotIn("shape_differs_from_observed_oval", [item["code"] for item in report["findings"]])

    def test_cli_outputs_separate_grounded_previews_and_preserves_input(self):
        proposal = self.folder / "candidate.json"
        original = json.dumps(self.candidate, indent=2).encode()
        proposal.write_bytes(original)
        output = self.folder / "review.json"
        subprocess.run([sys.executable, "-m", "diagramengine.vision", "review", str(self.raster),
                        str(proposal), str(output)], check=True, capture_output=True, timeout=45)
        self.assertEqual(proposal.read_bytes(), original)
        report = json.loads(output.read_text(encoding="utf-8"))
        previews = report["grounded_preview"]
        self.assertEqual(previews["faithful"]["diagram"], reconstruct(report["grounded_proposal"]))
        self.assertIn("redesign", previews)
        self.assertEqual([edge["id"] for edge in previews["faithful"]["diagram"]["edges"]],
                         [edge["id"] for edge in previews["redesign"]["diagram"]["edges"]])


    def test_preview_reference_check_preserves_variants_and_reports_abstention(self):
        from PIL import Image

        candidate = self.folder / "candidate.json"
        contents = json.dumps(self.candidate, indent=2).encode()
        candidate.write_bytes(contents)
        blank = self.folder / "blank.png"
        Image.new("RGB", (640, 280), "#f7f8fb").save(blank)

        def preview(name, raster=None):
            output = self.folder / (name + ".json")
            args = [] if raster is None else ["--review-image", str(raster)]
            subprocess.run([sys.executable, "-m", "diagramengine.vision", "preview", str(candidate), str(output),
                            "--provider", "proposal", *args], check=True, capture_output=True, timeout=45)
            return json.loads(output.read_text(encoding="utf-8"))

        baseline = preview("baseline")
        self.assertNotIn("reference_check", baseline)
        reviewed = preview("compared", self.raster)
        report = reviewed.pop("reference_check")
        self.assertEqual(reviewed, baseline)
        self.assertEqual(report["sha256"], sha256(self.raster.read_bytes()).hexdigest())
        self.assertEqual(report["status"], "compared")
        self.assertEqual((report["region_matches"], report["connection_matches"]), (4, 1))
        self.assertIn({"subject": 'Connection "reversed"', "section": "connections", "id": "reversed",
                       "code": "relationship_differs_from_observation"}, report["issues"])
        self.assertTrue(any(item["code"] == "observed_arrow_unmatched" for item in report["issues"]))

        abstained = preview("abstained", blank)
        report = abstained.pop("reference_check")
        self.assertEqual(abstained, baseline)
        self.assertEqual(report["sha256"], sha256(blank.read_bytes()).hexdigest())
        self.assertEqual(report["status"], "abstained")
        self.assertIn("No supported", report["detail"])
        self.assertEqual(candidate.read_bytes(), contents)


if __name__ == "__main__":
    unittest.main()
