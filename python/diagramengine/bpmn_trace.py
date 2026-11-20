"""Deterministically walk explicitly supplied paths through a native process."""

from dataclasses import asdict, dataclass

from . import Open, _fail, _kernel


@dataclass(frozen=True)
class BpmnDecision:
    """Outgoing sequence-flow IDs at one visit to a branching gateway."""

    gateway: str
    flows: tuple[str, ...]
    occurrence: int = 1


@dataclass(frozen=True)
class BpmnTaskTime:
    """Explicit scenario duration for a declared task, in whole milliseconds."""

    task: str
    milliseconds: int


def TraceBpmn(document, *, start: str | None = None, decisions: tuple[BpmnDecision, ...] = (),
              task_times: tuple[BpmnTaskTime, ...] = (), max_events: int = 2000,
              node: str = "node", timeout: float = 60, include_path: bool = False):
    """Trace a bounded, read-only process scenario with a deterministic clock."""

    if not isinstance(decisions, (tuple, list)) or not all(isinstance(choice, BpmnDecision) for choice in decisions):
        _fail("Supply a sequence of BpmnDecision values")
    if not isinstance(task_times, (tuple, list)) or not all(isinstance(timing, BpmnTaskTime) for timing in task_times):
        _fail("Supply a sequence of BpmnTaskTime values")
    return _kernel(dict(operation="traceBpmn", document=Open(document), start=start,
                        decisions=[asdict(choice) for choice in decisions],
                        task_times=[asdict(timing) for timing in task_times],
                        max_events=max_events, include_path=include_path), node, timeout)
