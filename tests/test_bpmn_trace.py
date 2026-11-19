import json
from pathlib import Path
import runpy

import pytest

from diagramengine import (BpmnDecision, BpmnParams, BpmnTaskTime, Diagram, Edge, Node,
                           NodeContentParams, TraceBpmn, Update, Export, Import, Open, Save)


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
