"""Structured BPMN concurrency and an explicitly mixed parallel gateway."""

from copy import deepcopy
from pathlib import Path
from runpy import run_path

import pytest

from diagramengine import (
    BpmnDecision, BpmnParams, BpmnTaskTime, Diagram, Edge, EdgeParams, Export, Import,
    Node, NodeContentParams, Open, Save, TraceBpmn, Update, ValidateBpmn,
)


example = run_path(str(Path(__file__).resolve().parents[1] / "examples/commissioning-release.py"))


def process(nodes, edges):
    return Diagram(
        [Node(identity, NodeContentParams=NodeContentParams(kind="bpmn-" + kind))
         for identity, kind in nodes],
        [Edge(identity, source, target, EdgeParams=EdgeParams(routing="orthogonal"))
         for identity, source, target in edges],
    )


def test_optional_parallel_region_waits_for_both_checks_and_keeps_exchange_exact(tmp_path):
    doc = example["commissioning_release"]()
    before = deepcopy(doc)
    native, foreign = tmp_path / "commissioning.diagram.json", tmp_path / "commissioning.bpmn"
    Save(doc, native)
    Export(doc, foreign)
    assert Open(native) == doc
    exchanged = Import(foreign)
    for paths, expected in (
        (("configuration-evidence",), 5000),
        (("bench-evidence",), 7500),
        (("configuration-evidence", "bench-evidence"), 7500),
    ):
        inputs = example["scenario"](*paths)
        trace = TraceBpmn(doc, **inputs)
        assert trace["status"] == "completed"
        assert trace["ends"] == [{"node": "released", "time_ms": expected}]
        inner = [(event["phase"], event["time_ms"]) for event in trace["trace"]
                 if event["node"] == "bench-join"]
        assert inner == ([("parallel_wait", 2500), ("parallel_join", 6500)]
                         if "bench-evidence" in paths else [])
        assert TraceBpmn(Open(native), **inputs) == TraceBpmn(exchanged, **inputs) == trace
    assert doc == before


def test_parallel_scope_has_distinct_waiting_legs_for_overlapping_occurrences():
    doc = process(
        [("start", "start"), ("fan", "parallel-gateway"), ("delay", "task"), ("arrive", "gateway"),
         ("scope", "inclusive-gateway"), ("fork", "parallel-gateway"), ("fast", "task"),
         ("slow", "task"), ("join", "parallel-gateway"), ("fallback", "task"),
         ("merge", "inclusive-gateway"), ("end", "end")],
        [("open", "start", "fan"), ("direct", "fan", "arrive"), ("deferred", "fan", "delay"),
         ("ready", "delay", "arrive"), ("prepare", "arrive", "scope"), ("bench", "scope", "fork"),
         ("fast-check", "fork", "fast"), ("slow-check", "fork", "slow"),
         ("fast-result", "fast", "join"), ("slow-result", "slow", "join"),
         ("bench-result", "join", "merge"), ("manual", "scope", "fallback"),
         ("manual-result", "fallback", "merge"), ("close", "merge", "end")],
    )
    inputs = dict(decisions=[BpmnDecision("scope", ("bench",)), BpmnDecision("scope", ("bench",), 2)],
                  task_times=[BpmnTaskTime("delay", 5), BpmnTaskTime("fast", 1), BpmnTaskTime("slow", 30)])
    complete = TraceBpmn(doc, **inputs)
    assert complete["ends"] == [{"node": "end", "time_ms": 30}, {"node": "end", "time_ms": 35}]
    waits = [event for event in complete["trace"] if event["phase"] == "parallel_wait"]
    assert [event["time_ms"] for event in waits] == [1, 6]
    partial = TraceBpmn(doc, max_events=waits[1]["sequence"], **inputs)
    assert partial["status"] == "limit_reached"
    assert partial["waiting"] == [
        {"node": "join", "occurrence": occurrence,
         "flows": [{"flow": "fast-result", "tokens": 1}, {"flow": "slow-result", "tokens": 0}]}
        for occurrence in (1, 2)
    ]


def test_structured_parallel_region_can_itself_contain_an_inclusive_pair():
    doc = process(
        [("start", "start"), ("scope", "inclusive-gateway"), ("manual", "task"),
         ("fork", "parallel-gateway"), ("audit", "task"), ("checks", "inclusive-gateway"),
         ("logs", "task"), ("metrics", "task"), ("check-join", "inclusive-gateway"),
         ("join", "parallel-gateway"), ("merge", "inclusive-gateway"), ("end", "end")],
        [("open", "start", "scope"), ("manual-choice", "scope", "manual"), ("bench", "scope", "fork"),
         ("audit-path", "fork", "audit"), ("check-path", "fork", "checks"),
         ("read-logs", "checks", "logs"), ("read-metrics", "checks", "metrics"),
         ("logs-ready", "logs", "check-join"), ("metrics-ready", "metrics", "check-join"),
         ("checks-ready", "check-join", "join"), ("audit-ready", "audit", "join"),
         ("bench-ready", "join", "merge"), ("manual-ready", "manual", "merge"),
         ("close", "merge", "end")],
    )
    result = TraceBpmn(doc, decisions=[BpmnDecision("scope", ("bench",)), BpmnDecision("checks", ("read-logs",))],
                       task_times=[BpmnTaskTime("logs", 30), BpmnTaskTime("audit", 15)])
    assert result["ends"] == [{"node": "end", "time_ms": 30}]
    assert [(event["node"], event["phase"], event["time_ms"]) for event in result["trace"]
            if event["phase"].endswith(("_wait", "_join"))] == [
        ("join", "parallel_wait", 15), ("check-join", "inclusive_join", 30),
        ("join", "parallel_join", 30), ("merge", "inclusive_join", 30),
    ]


def test_nested_parallel_scope_with_independent_input_is_refused():
    doc = example["commissioning_release"]()
    invalid_scope = Update(
        doc, nodes=[Node("external", NodeContentParams=NodeContentParams(kind="bpmn-start"))],
        edges=[Edge("unrelated", "external", "current")],
    )
    assert ValidateBpmn(invalid_scope)["valid"]
    with pytest.raises(ValueError, match="Parallel join bench-join needs one split"):
        TraceBpmn(invalid_scope, start="request", **example["scenario"]("bench-evidence"))


def test_nested_exclusive_route_returns_one_token_to_inclusive_join(tmp_path):
    transport = run_path(str(Path(__file__).resolve().parents[1] / "examples/transport-exception.py"))
    doc = transport["transport_exception"]()
    before = deepcopy(doc)
    output = tmp_path / "transport.bpmn"
    Export(doc, output)
    for route, expected, first_wait in (("road", 5700, 2100), ("rail", 7700, 4800)):
        inputs = transport["scenario"]("take-" + route)
        result = TraceBpmn(doc, **inputs)
        assert result["ends"] == [{"node": "close", "time_ms": expected}]
        assert [event["phase"] for event in result["trace"] if event["node"] == "route-ready"] == ["merge"]
        assert next(event for event in result["trace"] if event["phase"] == "inclusive_wait")["time_ms"] == first_wait
        assert TraceBpmn(Import(output), **inputs) == result
    assert doc == before
    external = Node("outside", NodeContentParams=NodeContentParams(kind="bpmn-start"))
    changed = Update(doc, nodes=[external], edges=[Edge("unrelated", "outside", "rail")])
    assert ValidateBpmn(changed)["valid"]
    with pytest.raises(ValueError, match="Exclusive join route-ready needs one split"):
        TraceBpmn(changed, start="open", **transport["scenario"]("take-rail"))


def test_mixed_parallel_gateway_consumes_one_per_input_then_forks_all_outputs(tmp_path):
    doc = process(
        [("start", "start"), ("fork", "parallel-gateway"), ("fast", "task"), ("slow", "task"),
         ("joint", "parallel-gateway"), ("archive", "task"), ("notify", "task"),
         ("archived", "end"), ("notified", "end")],
        [("open", "start", "fork"), ("fast-track", "fork", "fast"), ("slow-track", "fork", "slow"),
         ("fast-ready", "fast", "joint"), ("slow-ready", "slow", "joint"),
         ("keep", "joint", "archive"), ("send", "joint", "notify"),
         ("done-archive", "archive", "archived"), ("done-notify", "notify", "notified")],
    )
    doc = Update(doc, "joint", BpmnParams=BpmnParams(gateway_direction="Mixed"))
    times = [BpmnTaskTime("fast", 3), BpmnTaskTime("slow", 7),
             BpmnTaskTime("archive", 4), BpmnTaskTime("notify", 2)]
    trace = TraceBpmn(doc, task_times=times)
    assert [(event["phase"], event["time_ms"], event["next_flows"]) for event in trace["trace"]
            if event["node"] == "joint"] == [
        ("parallel_wait", 3, []), ("parallel_join", 7, ["keep", "send"]),
    ]
    assert trace["ends"] == [{"node": "notified", "time_ms": 9}, {"node": "archived", "time_ms": 11}]
    foreign = tmp_path / "mixed.bpmn"
    Export(doc, foreign)
    assert TraceBpmn(Import(foreign), task_times=times) == trace
