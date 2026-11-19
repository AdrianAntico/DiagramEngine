"""Data-only correction does not give the provider a wider editing scope."""

from copy import deepcopy
import unittest
from unittest.mock import patch

from diagramengine.operator_inference import propose


class LocalOperatorCorrection(unittest.TestCase):
    def test_connection_correction_changes_only_the_reported_id(self):
        actions = [
            {"action_type": "add_connection", "id": "@e1", "source": "@n1", "target": "@n2"},
            {"action_type": "set_style", "kind": "node", "ids": ["@n1"], "style": {"fill": "#c5ecff"}},
        ]
        feedback = {"code": "new_identity_required", "action_type": "add_connection",
                    "action_index": 0, "field": "id", "received": "@e1", "candidate": actions}
        request = {"model": "fixture", "request": "Add connection named branch and style its source.", "guided": True,
                   "context": {}, "feedback": feedback}
        options = {"done": True, "done_reason": "stop"}
        with patch("diagramengine.operator_inference.ollama_models", return_value=["fixture"]), \
             patch("diagramengine.operator_inference.communication_guidance",
                   return_value={"directives": [], "receipt": {"status": "unavailable"}}), \
             patch("diagramengine.operator_inference._ollama", return_value={**options, "response": '{"id":"branch"}'}) as call:
            result = propose(request)
            self.assertEqual(result["correction"], {"field": "id", "action_index": 0})
            self.assertEqual(result["actions"], [{**actions[0], "id": "branch"}, actions[1]])
            self.assertEqual(actions[0]["id"], "@e1")
            self.assertIn('single "id" field', call.call_args.args[1]["prompt"])
            for rejected in ('{"id":"branch","target":"other"}', '{"id":"@n1"}', '{"id":""}'):
                call.return_value = {**options, "response": rejected}
                result = propose(request)
                self.assertIsNone(result["actions"])
                self.assertIn("only a new connection ID", result["error"])

    def test_direction_correction_changes_only_the_exact_index_and_field(self):
        actions = [
            {"action_type": "add_connection", "id": "1", "source": "@n1", "target": "@n2",
             "direction": "bidirectional", "routing": "orthogonal"},
            {"action_type": "add_connection", "id": 1, "source": "@n2", "target": "@n1",
             "label": "Keep this edge", "routing": "straight"},
            {"action_type": "set_style", "kind": "node", "ids": ["@n1"], "style": {"fill": "#c5ecff"}},
        ]
        feedback = {"code": "goal_edge_direction_mismatch", "action_type": "add_connection",
                    "action_index": 1, "edge_id": 1, "field": "direction", "candidate": actions,
                    "actual_direction": "directed", "expected_direction": "undirected"}
        request = {"model": "fixture", "request": "Add the declared connections and style.",
                   "guided": True, "context": {}, "feedback": feedback, "guide": {"enabled": False, "goals": 2}}
        before = deepcopy(request)
        response = {"done": True, "done_reason": "stop"}
        with patch("diagramengine.operator_inference.ollama_models", return_value=["fixture"]), \
             patch("diagramengine.operator_inference._ollama") as provider:
            provider.return_value = {**response, "response": '{"direction":"undirected"}'}
            result = propose(request)
            self.assertEqual(result["correction"], {"field": "direction", "action_index": 1})
            self.assertEqual(result["actions"], [actions[0], {**actions[1], "direction": "undirected"}, actions[2]])
            self.assertEqual(request, before)
            self.assertIn('ID 1.', provider.call_args.args[1]["prompt"])
            self.assertIn('only "direction"', provider.call_args.args[1]["prompt"])
            self.assertNotIn("Keep this edge", provider.call_args.args[1]["prompt"])
            for rejected in ('{"direction":"directed"}', '{"direction":"UNDIRECTED"}',
                             '{"direction":"undirected","source":"elsewhere"}', '["undirected"]',
                             '{"direction":"undirected","direction":"undirected"}'):
                with self.subTest(rejected=rejected):
                    provider.return_value = {**response, "response": rejected}
                    result = propose(request)
                    self.assertIsNone(result["actions"])
                    self.assertIn("only the exact connection direction", result["error"])
                    self.assertEqual(request, before)

    def test_bad_direction_feedback_refuses_before_the_provider_runs(self):
        actions = [{"action_type": "add_connection", "id": 1, "source": "@n1", "target": "@n2",
                    "direction": "directed"}]
        feedback = {"code": "goal_edge_direction_mismatch", "action_type": "add_connection",
                    "action_index": 0, "edge_id": 1, "field": "direction", "candidate": actions,
                    "actual_direction": "directed", "expected_direction": "bidirectional"}
        request = {"model": "fixture", "request": "Connect the selected nodes.", "guided": True,
                   "context": {}, "feedback": feedback}
        invalid = [{"edge_id": "1"}, {"edge_id": True}, {"action_index": True}, {"action_index": 2},
                   {"field": "id"}, {"actual_direction": "undirected"}, {"expected_direction": "DIRECTED"},
                   {"expected_direction": "directed"}, {"candidate": [None]}]
        with patch("diagramengine.operator_inference.ollama_models") as models, \
             patch("diagramengine.operator_inference._ollama") as provider:
            for update in invalid:
                with self.subTest(update=update):
                    with self.assertRaisesRegex(ValueError, "Invalid connection direction repair feedback"):
                        propose({**request, "feedback": {**feedback, **update}})
            provider.assert_not_called()
            models.assert_not_called()


if __name__ == "__main__":
    unittest.main()
