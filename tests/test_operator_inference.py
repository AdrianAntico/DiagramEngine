"""Data-only correction does not give the provider a wider editing scope."""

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


if __name__ == "__main__":
    unittest.main()
