"""Optional Intelligence package handoff and typed dependency coverage."""

import importlib.util
import os
import unittest
from unittest.mock import patch

from diagramengine.operator_intelligence import communication_guidance, review_plan_dependencies


class OperatorIntelligenceTests(unittest.TestCase):
    def test_unavailable_owners_are_explicit_and_optional(self):
        def missing(name):
            raise ModuleNotFoundError(name=name)

        with patch("diagramengine.operator_intelligence.import_module", side_effect=missing):
            self.assertEqual(communication_guidance("Rename Intake")["receipt"]["status"], "unavailable")
            review = review_plan_dependencies([
                {"action_type": "add_connection", "source": "Cache", "target": "Storage"},
                {"action_type": "add_node", "id": "Cache"},
            ])
        self.assertEqual(review["status"], "unavailable")
        self.assertEqual(review["order_issues"][0]["producer"], 2)
        self.assertIsNone(review["compilation_status"])

    def test_existing_or_ambiguous_ids_do_not_invent_declared_dependencies(self):
        for actions in [
            [{"action_type": "add_node", "id": 1}, {"action_type": "set_label", "kind": "node", "id": "1"}],
            [{"action_type": "add_node", "id": "cache"}, {"action_type": "set_label", "kind": "edge", "id": "cache"}],
            [{"action_type": "add_node", "id": "X"}, {"action_type": "group", "id": "X"},
             {"action_type": "set_label", "kind": "node", "id": "X"}],
            [{"action_type": "add_node", "id": 1}, {"action_type": "set_label", "kind": "node", "id": True}],
        ]:
            report = review_plan_dependencies(actions)
            self.assertEqual(report["status"], "not_applicable")
            self.assertEqual(report["order_issues"], [])

    @unittest.skipUnless(importlib.util.find_spec("reasoningintelligence"), "optional ReasoningIntelligence")
    def test_owner_compiles_declared_steps_and_refuses_cycle(self):
        review = review_plan_dependencies([
            {"action_type": "set_label", "kind": "node", "id": 1},
            {"action_type": "add_node", "id": "1"},
            {"action_type": "add_node", "id": 1},
            {"action_type": "add_connection", "id": "Join", "source": 1, "target": "1"},
            {"action_type": "set_style", "kind": "edge", "ids": ["Join"]},
        ])
        self.assertEqual(review["status"], "reviewed")
        self.assertEqual(review["compilation_status"], "passed")
        self.assertEqual(review["dependency_count"], 4)
        self.assertEqual([(item["consumer"], item["producer"], item["id"])
                          for item in review["order_issues"]], [(1, 3, 1)])
        self.assertIs(review["executes"], False)
        self.assertEqual(review["confidence"], "not_established")

        cyclic = review_plan_dependencies([
            {"action_type": "add_node", "id": "A", "parent": "B"},
            {"action_type": "group", "id": "B", "ids": ["A"]},
        ])
        self.assertEqual(cyclic["status"], "reviewed")
        self.assertEqual(cyclic["compilation_status"], "failed")
        self.assertIn("formal.circular_dependency", [item["rule_id"] for item in cyclic["diagnostics"]])

    @unittest.skipUnless(os.getenv("DIAGRAMENGINE_TEST_COMMUNICATION_OWNER") == "1", "qualified optional CI environment")
    def test_owner_returns_checked_short_constraints(self):
        guidance = communication_guidance("Add a worker to Queue and connect it to Storage.")
        self.assertEqual(guidance["receipt"]["schema"], "ci_brief_v1")
        self.assertEqual(guidance["receipt"]["status"], "applied")
        self.assertEqual(guidance["receipt"]["verdict"], "MET")
        self.assertGreater(len(guidance["directives"]), 0)
        self.assertTrue(all(0 < len(line) <= 240 for line in guidance["directives"]))


if __name__ == "__main__":
    unittest.main()
