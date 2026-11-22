"""Independent truth scoring must expose reversed and unsupported links."""

from pathlib import Path
from runpy import run_path
from unittest import TestCase

_benchmark = run_path(str(Path(__file__).resolve().parents[1] / "tools" / "verify_incremental_reconstruction.py"))
_link_accuracy = _benchmark["_link_accuracy"]
_match_geometry = _benchmark["_match_geometry"]
_structure_measure = _benchmark["_structure_measure"]


class ReconstructionBenchmarkTest(TestCase):
    def test_directions_and_ambiguous_pairs_are_separate_from_endpoints(self):
        actual = [("B", "A", "directed"), ("C", "B", "bidirectional"), ("C", "A", "directed"),
                  ("", "A", "directed")]
        expected = [("A", "B", "directed"), ("B", "C", "bidirectional")]
        result = _link_accuracy(actual, expected, [("A", "C")])
        self.assertEqual(result["endpoints"], {"predicted": 3, "expected": 2, "correct": 2,
                                                "precision": .6667, "recall": 1})
        self.assertEqual(result["ambiguous_predictions"], 1)
        self.assertEqual(result["direction_given_matched_pair"], {"correct": 1, "compared": 2, "accuracy": .5})
        self.assertEqual(result["relationships_with_direction"]["recall_wilson_95"], [.0945, .9055])

    def test_mapping_does_not_use_ocr_or_duplicate_evidence(self):
        observed = {1: (0, 0, 20, 10), "1": (0, 0, 10, 10), "duplicate": (0, 0, 10, 10)}
        expected = {"left": {"bounds": (0, 0, 10, 10)}, "right": {"bounds": (10, 0, 20, 10)}}
        matches = _match_geometry(observed, expected, .35)
        self.assertEqual(matches[1], "right")
        self.assertEqual(set(matches.values()), {"left", "right"})
        self.assertEqual(len(matches), 2)

    def test_child_geometry_is_scaled_and_parent_relative(self):
        def node(identity, parent, x, y, width, height, label, shape):
            return {"id": identity, "label": label, "NodeParams": {
                "parent": parent, "x": x, "y": y, "width": width, "height": height, "shape": shape}}

        document = {"metadata": {"reconstruction": {"analysis": {"native_units_per_pixel": 2}}},
                    "nodes": [node(1, None, 20, 20, 760, 760, "Network", "group"),
                              node("1", 1, 8, 10, 140, 66, "Misspelled", "rectangle")],
                    "edges": []}
        truth = {"nodes": [{"id": "outer", "bounds": [10, 10, 390, 390], "shape": "group", "label": "Network"},
                           {"id": "inner", "bounds": [14, 15, 84, 48], "shape": "rectangle", "label": "Registry",
                            "parent": "outer"}], "grouping_annotated": True}
        result = _structure_measure(document, truth)
        self.assertEqual(result["mean_matched_box_iou"], 1)
        self.assertEqual(result["nodes"]["recall"], 1)
        self.assertEqual(result["groups"]["recall"], 1)
        self.assertEqual(result["memberships"]["recall"], 1)
        self.assertEqual(result["exact_text_in_matches"], {"correct": 1, "compared": 2, "annotated": 2})
        self.assertNotIn("endpoints", result)

    def test_no_predictions_records_zero_recall_and_undefined_precision(self):
        result = _link_accuracy([], [("A", "B", "directed")])
        self.assertEqual(result["relationships_with_direction"]["recall"], 0)
        self.assertIsNone(result["relationships_with_direction"]["precision"])
        self.assertIsNone(result["direction_given_matched_pair"]["accuracy"])
