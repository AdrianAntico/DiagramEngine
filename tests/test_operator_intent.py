"""Owner integration for native goal observations and bounded parent repair."""

import importlib.util
import unittest
from unittest.mock import patch

from diagramengine.operator_inference import propose
from diagramengine.operator_intent import check_intent


class OperatorIntent(unittest.TestCase):
    @unittest.skipUnless(importlib.util.find_spec("reasoningintelligence"), "optional reasoning owner")
    def test_inspected_parent_contradiction_and_observed_success(self):
        predicate = {"predicate": "node.parent", "args": [1]}
        goal = {"schema": "rsn_goal_v1", "id": "diagram", "requirements": [
            {"id": "container", **predicate, "expect": "group"}]}
        plan = {"schema": "rsn_plan_v1", "id": "draft", "actions": [
            {"id": "step-1", "depends_on": [], "preconditions": [], "postconditions": []}]}

        def state(value, source, kind="inspection"):
            return {"schema": "rsn_state_v1", "evidence": [
                {**predicate, "value": value, "source": source, "kind": kind}]}

        native_wrong = state(None, "native-preview:1")
        explicit = {"goal": goal, "plan": plan, "initial": None, "predicted": native_wrong, "observed": None}
        self.assertEqual(check_intent(explicit)["status"], "contradicted")
        self.assertEqual(check_intent({**explicit, "predicted": state("group", "model", "assertion")})["status"], "unverified")
        corrected = {**explicit, "predicted": state("group", "native-preview:1")}
        self.assertEqual(check_intent(corrected)["status"], "satisfied")
        self.assertEqual(check_intent({**corrected, "observed": state("group", "native-applied:2")})["phase"], "observed")
        self.assertEqual(check_intent({**corrected, "observed": state(None, "native-applied:2")})["status"], "contradicted")

    def test_correction_replaces_only_the_parent(self):
        draft = [{"action_type": "add_node", "id": "new", "label": "New", "x": 100, "y": 100},
                 {"action_type": "add_connection", "id": "connection", "source": "@n2", "target": "new"}]
        feedback = {"code": "goal_parent_mismatch", "action_type": "add_node", "field": "parent",
                    "action_index": 0, "expected_handle": "@n1", "candidate": draft}
        request = {"request": "Add New inside Inputs.", "model": "fixture", "guided": True, "context": {}, "feedback": feedback,
                   "guide": {"enabled": False, "goals": 2}}
        with patch("diagramengine.operator_inference.ollama_models", return_value=["fixture"]), \
             patch("diagramengine.operator_inference._ollama", return_value={
                 "done": True, "done_reason": "stop", "response": '{"parent":"@n1"}'}) as call:
            result = propose(request)
            self.assertEqual(result["actions"], [{**draft[0], "parent": "@n1"}, draft[1]])
            self.assertEqual(result["correction"], {"field": "parent", "action_index": 0})
            self.assertNotIn("parent", draft[0])
            call.return_value["response"] = '{"parent":"@n2","x":90}'
            self.assertIsNone(propose(request)["actions"])


if __name__ == "__main__":
    unittest.main()
