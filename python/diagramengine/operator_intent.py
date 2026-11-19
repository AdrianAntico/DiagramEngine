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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input")
    parser.add_argument("output")
    args = parser.parse_args()
    try:
        result = check_intent(_decode(_bounded(args.input, 256 * 1024)))
        with Path(args.output).open("x", encoding="utf-8") as stream:
            json.dump(result, stream, ensure_ascii=True, allow_nan=False)
    except (ValueError, OSError, TypeError, KeyError, RecursionError) as error:
        parser.exit(1, f"Goal evaluation failed: {error}\n")


if __name__ == "__main__":
    main()
