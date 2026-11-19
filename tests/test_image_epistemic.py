"""The private owner carries hypotheses without deciding native edges."""

import importlib.util
import json
import unittest
from copy import deepcopy
from unittest.mock import patch

from diagramengine.image_epistemic import project_image_evidence


def witness():
    shaft = {
        "id": "stroke-1", "axis": "horizontal", "proposal_connection": None,
        "ends": [{"region": identity, "arrowhead": False} for identity in ("node-20-10", "node-150-10")],
    }
    return {"reference": {"sha256": "c" * 64, "format": "PNG", "width": 260, "height": 96}, "strokes": [shaft]}


class ImageEpistemic(unittest.TestCase):
    def test_missing_owner_and_ambiguous_time_are_explicit(self):
        with patch("diagramengine.image_epistemic.import_module",
                   side_effect=ModuleNotFoundError(name="epistemicintelligence")):
            result = project_image_evidence(witness(), "2026-01-20T17:00:00-07:00")
        self.assertEqual(result["status"], "owner_unavailable")
        self.assertEqual(result["episodes"], [])
        with self.assertRaisesRegex(ValueError, "UTC offset"):
            project_image_evidence(witness(), "2026-01-20T17:00:00")

    @unittest.skipUnless(importlib.util.find_spec("epistemicintelligence"), "Optional qualified owner")
    def test_installed_owner_retains_source_and_unquantified_competitors(self):
        from epistemicintelligence import restore

        original = witness()
        report = project_image_evidence(original, "2026-01-20T17:00:00Z")
        if report["status"] == "unquantified_hypothesis_unavailable":
            self.skipTest("Installed owner predates explicit unquantified hypotheses")
        self.assertEqual(report["status"], "reviewed")
        self.assertEqual(len(report["episodes"]), 1)
        episode = restore(json.loads(json.dumps(report["episodes"][0], allow_nan=False)))
        self.assertTrue(episode["as_of_body_sealed"])
        self.assertIsNone(episode["recommendation"])
        self.assertFalse(episode["executes"])
        self.assertEqual(episode["confidence"], "not_established")
        self.assertEqual(episode["evidence_available"][0]["revision"], original["reference"]["sha256"])
        self.assertEqual(episode["evidence_available"][0]["payload"]["stroke"], original["strokes"][0])
        self.assertEqual(len(episode["hypotheses"]), 5)
        for alternative in episode["hypotheses"]:
            self.assertEqual(alternative["disposition"], "UNRESOLVED")
            self.assertIsNone(alternative["prior_belief"])
            self.assertIsNone(alternative["posterior_belief"])
        self.assertEqual(original, witness())

        covered = deepcopy(original)
        covered["strokes"][0]["ends"][1]["arrowhead"] = True
        covered["strokes"][0]["proposal_connection"] = "connection-1"
        self.assertEqual(project_image_evidence(covered, "2026-01-20T17:00:00Z")["status"], "no_unresolved_strokes")


if __name__ == "__main__":
    unittest.main()
