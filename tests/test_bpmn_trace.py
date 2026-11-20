import json
from pathlib import Path
import runpy

import pytest

from diagramengine import (BpmnDecision, BpmnParams, BpmnTaskTime, Diagram, Edge, Node,
                           NodeContentParams, TraceBpmn, Update, Export, Import, Open, Save, ValidateBpmn)


example = runpy.run_path(str(Path(__file__).resolve().parents[1]/"examples/infrastructure-cutover.py"))


def options(flow):
    choices,times=example["scenario"](flow)
    return dict(decisions=choices,task_times=times)


def test_parallel_timer_and_two_explicit_branch_outcomes(tmp_path):
    graph=example["infrastructure_cutover"]()
    baseline=json.dumps(graph)
    for action,time in (("apply-route",10000),("hold-route",9500)):
        result=TraceBpmn(graph,**options(action))
        assert result["status"]=="completed" and result["elapsed_ms"]==time
        assert result["ends"]==[{"node":"end","time_ms":time}]
        assert next(row for row in result["trace"] if row["phase"]=="timer_fired")["time_ms"]==6250
        assert next(row for row in result["trace"] if row["phase"]=="parallel_wait")["time_ms"]==7250
        assert next(row for row in result["trace"] if row["phase"]=="parallel_join")["time_ms"]==8500
        assert result==TraceBpmn(graph,**options(action))
    assert json.dumps(graph)==baseline
    native=tmp_path/"workflow.diagram.json"
    Save(graph,native)
    assert TraceBpmn(native,**options("apply-route"))==TraceBpmn(Open(native),**options("apply-route"))
    foreign=tmp_path/"workflow.bpmn"
    Export(graph,foreign)
    assert TraceBpmn(Import(foreign),**options("apply-route"))==TraceBpmn(graph,**options("apply-route"))


def test_trace_requires_explicit_decision_even_for_default():
    graph=example["infrastructure_cutover"]()
    result=TraceBpmn(graph,task_times=options("apply-route")["task_times"])
    assert result["status"]=="decision_required"
    assert result["ends"]==[]
    assert result["decision"]=={"gateway":"decision","occurrence":1,"available_flows":["apply-route","hold-route"]}
    assert result["trace"][-1]["next_flows"]==[]
    with pytest.raises(ValueError,match="Invalid declared decision"):
        TraceBpmn(graph,decisions=(BpmnDecision("decision",("discard",)),))
    with pytest.raises(ValueError,match="positive occurrence"):
        TraceBpmn(graph,decisions=(BpmnDecision("decision",("apply-route",),0),))
    with pytest.raises(ValueError,match="whole-millisecond BpmnTaskTime"):
        TraceBpmn(graph,task_times=(BpmnTaskTime("window",1),))
    with pytest.raises(ValueError,match="whole-millisecond precision"):
        TraceBpmn(Update(graph,"window",BpmnParams=BpmnParams(duration="PT0.0001S")),**options("apply-route"))


def test_opt_in_traversals_count_arrivals_not_scheduled_flows_or_completions():
    graph = example["infrastructure_cutover"]()
    ordinary = TraceBpmn(graph, **options("apply-route"))
    report = TraceBpmn(graph, include_path=True, **options("apply-route"))
    counts = {entry["flow"]: entry["count"] for entry in report.pop("flow_traversals")}
    assert report == ordinary
    assert counts["apply-route"] == counts["split-observe"] == 1
    assert "hold-route" not in counts
    for phase in ("timer_started", "task_started"):
        event = next(item for item in report["trace"] if item["phase"] == phase)
        assert counts[event["flow"]] == 1
    partial = TraceBpmn(graph, max_events=1, include_path=True)
    assert partial["status"] == "limit_reached" and partial["pending"]
    assert partial["flow_traversals"] == []
    with pytest.raises(ValueError, match="include_path must be boolean"):
        TraceBpmn(graph, include_path=1)



@pytest.mark.parametrize("kind", ["bpmn-gateway", "bpmn-inclusive-gateway"])
def test_conditioned_merge_remains_valid_for_exchange_and_refuses_trace(kind, tmp_path):
    graph = example["infrastructure_cutover"]()
    for identity in ("split", "join"):
        graph = Update(graph, identity, NodeContentParams=NodeContentParams(kind=kind))
    timings = options("apply-route")["task_times"]
    choices = [BpmnDecision("split", ["split-observe"]), BpmnDecision("decision", ["apply-route"])]
    assert TraceBpmn(graph, decisions=choices, task_times=timings)["status"] == "completed"
    guarded = Update(graph, "join-decision", kind="edge",
                     BpmnParams=BpmnParams(condition="change_window_approved"))
    before = json.dumps(guarded)
    assert ValidateBpmn(guarded)["valid"]
    exchange = tmp_path / "guarded.bpmn"
    Export(guarded, exchange)
    assert "change_window_approved" in exchange.read_text(encoding="utf-8")
    for document in (guarded, Import(exchange)):
        with pytest.raises(ValueError, match="unconditional merge exit or an explicit downstream decision at join"):
            TraceBpmn(document, decisions=choices, task_times=timings)
    assert json.dumps(guarded) == before


def bpm_node(id,kind):
    return Node(id,NodeContentParams=NodeContentParams(kind=kind))


def test_incomplete_join_reports_which_flow_is_missing():
    graph=Diagram([
        bpm_node("start","bpmn-start"),bpm_node("choice","bpmn-gateway"),bpm_node("left","bpmn-task"),
        bpm_node("right","bpmn-task"),bpm_node("join","bpmn-parallel-gateway"),bpm_node("end","bpmn-end")
    ], [Edge("begin","start","choice"),Edge("choose-left","choice","left"),Edge("choose-right","choice","right"),
        Edge("left-done","left","join"),Edge("right-done","right","join"),Edge("close","join","end")],id="blocked")
    report=TraceBpmn(graph,decisions=(BpmnDecision("choice",("choose-left",)),))
    assert report["ends"]==[] and report["status"]=="deadlock"
    assert report["waiting"]==[{"node":"join","flows":[{"flow":"left-done","tokens":1},{"flow":"right-done","tokens":0}]}]


def test_loop_uses_visit_number_and_stops_at_requested_event_limit():
    graph=Diagram([bpm_node("start","bpmn-start"),bpm_node("retry","bpmn-gateway"),
                   bpm_node("step","bpmn-task"),bpm_node("end","bpmn-end")],
                  [Edge("begin","start","retry"),Edge("repeat","retry","step"),Edge("finished","retry","end"),
                   Edge("again","step","retry")],id="retry-flow")
    chosen=(BpmnDecision("retry",("repeat",)),BpmnDecision("retry",("finished",),2))
    report=TraceBpmn(graph,decisions=chosen,task_times=(BpmnTaskTime("step",250),))
    assert report["ends"]==[{"node":"end","time_ms":250}]
    bounded=TraceBpmn(graph,decisions=chosen,max_events=3)
    assert len(bounded["trace"])==3 and len(bounded["pending"])==1
    assert bounded["status"]=="limit_reached" and bounded["ends"]==[]
    more = (BpmnDecision("retry", ("repeat",), 1), BpmnDecision("retry", ("repeat",), 2),
            BpmnDecision("retry", ("finished",), 3))
    repeated = TraceBpmn(graph, decisions=more, include_path=True)
    counts = {item["flow"]: item["count"] for item in repeated["flow_traversals"]}
    assert counts == {"begin": 1, "repeat": 2, "again": 2, "finished": 1}


def test_inclusive_split_and_multiple_starts_remain_explicit():
    graph=Diagram([bpm_node("start","bpmn-start"),bpm_node("second","bpmn-start"),
                   bpm_node("choice","bpmn-inclusive-gateway"),
                   bpm_node("left","bpmn-end"),bpm_node("right","bpmn-end")],
                  [Edge("open","start","choice"),Edge("other","second","right"),
                   Edge("select-left","choice","left"),Edge("select-right","choice","right")],id="inclusive")
    with pytest.raises(ValueError,match="Choose one declared start"):
        TraceBpmn(graph)
    report=TraceBpmn(graph,start="start",decisions=(BpmnDecision("choice",("select-right","select-left")),))
    assert [row["node"] for row in report["ends"]]==["left","right"]


def test_inclusive_join_waits_only_for_selected_paths_and_preserves_nested_scope(tmp_path):
    path = Path(__file__).resolve().parents[1]/"examples"/"manufacturing-release.py"
    manufacturing = runpy.run_path(str(path))
    diagram = manufacturing["manufacturing_release"]()
    scenario = manufacturing["scenario"]
    cases = [
        (scenario("batch-check"), [("ready", "inclusive_join", 6000)], 7000),
        (scenario("sensor-check", sensors=("thermal-check", "vibration-check")),
         [("measured", "inclusive_wait", 2000), ("measured", "inclusive_join", 4500),
          ("ready", "inclusive_join", 4500)], 5500),
        (scenario("batch-check", "sensor-check", sensors=("thermal-check",)),
         [("measured", "inclusive_join", 2000), ("ready", "inclusive_wait", 2000),
          ("ready", "inclusive_join", 6000)], 7000),
    ]
    baseline = Open(diagram)
    foreign = tmp_path/"release.bpmn"
    Export(diagram, foreign)
    exchanged = Import(foreign)
    for settings, expected, end in cases:
        report = TraceBpmn(diagram, **settings)
        assert report["status"] == "completed" and report["waiting"] == []
        assert report["ends"] == [{"node":"end", "time_ms":end}]
        assert [(row["node"],row["phase"],row["time_ms"]) for row in report["trace"]
                if row["phase"].startswith("inclusive_")] == expected
        assert TraceBpmn(exchanged, **settings) == report
    assert diagram == baseline


def test_structured_inclusive_join_refuses_independent_or_exiting_legs():
    nodes = [bpm_node(ident, kind) for ident,kind in [
        ("start","bpmn-start"), ("split","bpmn-inclusive-gateway"), ("left","bpmn-task"),
        ("right","bpmn-task"), ("join","bpmn-inclusive-gateway"), ("end","bpmn-end"),
        ("escape","bpmn-end"), ("external","bpmn-start"),
    ]]
    diagram = Diagram(nodes, [Edge("begin","start","split"), Edge("left-choice","split","left"),
        Edge("right-choice","split","right"), Edge("left-done","left","join"),
        Edge("right-done","right","join"), Edge("close","join","end"),
        Edge("skip","split","escape"), Edge("unrelated","external","join")])
    with pytest.raises(ValueError, match="Inclusive join join needs one split"):
        TraceBpmn(diagram, start="start", decisions=(BpmnDecision("split", ("left-choice",)),))


def test_inclusive_join_keeps_concurrent_visits_separate():
    model = Diagram([bpm_node(ident,kind) for ident,kind in [
        ("start","bpmn-start"), ("fan","bpmn-parallel-gateway"), ("late","bpmn-task"),
        ("fold","bpmn-gateway"), ("split","bpmn-inclusive-gateway"), ("slow","bpmn-task"),
        ("fast","bpmn-task"), ("join","bpmn-inclusive-gateway"), ("end","bpmn-end"),
    ]], [Edge(ident,source,target) for ident,source,target in [
        ("start-fan","start","fan"), ("first","fan","fold"), ("second","fan","late"),
        ("late-fold","late","fold"), ("long","split","slow"), ("short","split","fast"),
        ("scope","fold","split"), ("fast-done","fast","join"), ("slow-done","slow","join"),
        ("close","join","end"),
    ]])
    timings = [BpmnTaskTime("late", 5), BpmnTaskTime("slow", 30)]
    first = BpmnDecision("split", ("long","short"))
    partial = TraceBpmn(model, decisions=[first], task_times=timings)
    assert partial["status"]=="decision_required" and partial["decision"]["occurrence"]==2
    assert partial["waiting"]==[{"node":"join","occurrence":1,"flows":[
        {"flow":"fast-done","tokens":1},{"flow":"slow-done","tokens":0}]}]
    second = BpmnDecision("split", ("short",), 2)
    report = TraceBpmn(model, decisions=[first,second], task_times=timings)
    assert [event["time_ms"] for event in report["ends"]]==[5,30]
    assert report["waiting"]==[]


def test_inclusive_nesting_limit_is_independent_of_authored_record_order():
    count = 65
    nodes = [bpm_node("start","bpmn-start"), bpm_node("end","bpmn-end")]
    edges = [Edge("open","start","split-0"), Edge("close","join-0","end")]
    for i in range(count):
        split,join,task=f"split-{i}",f"join-{i}",f"check-{i}"
        nodes.extend([bpm_node(split,"bpmn-inclusive-gateway"), bpm_node(join,"bpmn-inclusive-gateway"),
                      bpm_node(task,"bpmn-task")])
        edges.extend([Edge(f"single-{i}",split,task),Edge(f"ready-{i}",task,join)])
        if i+1<count:
            edges.extend([Edge(f"nested-{i}",split,f"split-{i+1}"), Edge(f"merge-{i}",f"join-{i+1}",join)])
        else:
            edges.append(Edge("shortcut",split,join))
    for order in (nodes, list(reversed(nodes))):
        doc=Diagram(order,edges)
        with pytest.raises(ValueError,match="up to 64 nested levels"):
            TraceBpmn(doc,decisions=[BpmnDecision("split-0",("single-0",))])
