"""Read-only adapter for ReasoningIntelligence plan validation."""

import argparse
import json
from pathlib import Path

from .vision import _bounded, _decode


def check_intent(value):
    fields = {"goal", "plan", "initial", "predicted", "observed"}
    if not isinstance(value, dict) or set(value) != fields:
        raise ValueError("Supply a goal, plan, predicted state and optional observed state")
    try:
        from reasoningintelligence import evaluate_goal_plan
    except ImportError:
        return {"status": "unavailable", "diagnostics": [
            {"code": "owner_unavailable", "message": "Install ReasoningIntelligence with the goal evaluation API to check this request."}]}
    # Only the editor may populate the inspected state. The model provides the
    # draft actions through a separate transport.
    return evaluate_goal_plan(value["goal"], value["plan"], value["predicted"], value["observed"], initial=value["initial"])


def select_strategy(value):
    if not isinstance(value, dict) or set(value) != {"model", "require_reasoning", "advanced"}:
        raise ValueError("Supply the selected local model and the interpretation requirements")
    model = value["model"]
    reasoning, advanced = value["require_reasoning"], value["advanced"]
    if not isinstance(model, str) or len(model) > 160 or type(reasoning) is not bool or type(advanced) is not bool:
        raise ValueError("Invalid local interpretation settings")
    try:
        from reasoningintelligence import select_execution_strategy
    except ImportError:
        # Restore the existing, explicit local-provider workflow when the
        # optional policy owner is absent. Declared checks still fail closed.
        if model and not advanced:
            return {"strategy": "reasoning" if reasoning else "local", "option_id": model,
                    "reason": "explicit_local_without_policy", "executes": False}
        return {"strategy": "clarify", "option_id": None, "reason": "policy_unavailable",
                "clarification": "Select a local model. Advanced routing requires the strategy API.",
                "executes": False}
    strategy = "advanced" if advanced else "reasoning" if reasoning else "local"
    options = [{"id": model, "strategy": strategy, "supports_reasoning": reasoning}] if model else []
    return select_execution_strategy(
        {"schema": "rsn_execution_task_v1", "intent": "advanced" if advanced else "interpret",
         "context": "ready", "private": True, "require_reasoning": reasoning,
         "clarification": "Choose an installed local model to interpret this request."},
        options, policy={"allow_advanced": advanced, "allow_external": False},
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input")
    parser.add_argument("output")
    parser.add_argument("--select-strategy", action="store_true")
    args = parser.parse_args()
    try:
        operation = select_strategy if args.select_strategy else check_intent
        result = operation(_decode(_bounded(args.input, 256 * 1024)))
        with Path(args.output).open("x", encoding="utf-8") as stream:
            json.dump(result, stream, ensure_ascii=True, allow_nan=False)
    except (ValueError, OSError, TypeError, KeyError, RecursionError) as error:
        parser.exit(1, f"Goal evaluation failed: {error}\n")


if __name__ == "__main__":
    main()
