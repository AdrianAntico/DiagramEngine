"""Typed BPMN process data and literal timer interchange."""
from xml.etree import ElementTree as ET

import pytest

from diagramengine import (
    BpmnParams, Code, Diagram, Discover, Edge, EdgeParams, Export, Import, Node,
    NodeContentParams, NodeParams, Open, Save, Update, ValidateBpmn,
)


def timer_process():
    def step(id, label, x, kind, config=None):
        return Node(id, label, NodeParams=NodeParams(x=x, y=66, width=70, height=70,
                    shape="ellipse", parent="lane"), NodeContentParams=NodeContentParams(kind=kind),
                    BpmnParams=config)
    lane = Node("lane", "Operations", NodeParams=NodeParams(x=20, y=20, width=560, height=210,
                shape="group"), BpmnParams=BpmnParams(role="lane"))
    nodes = [lane, step("start", "Requested", 45, "bpmn-start"),
             step("wait", "Review window", 220, "bpmn-timer-catch", BpmnParams(duration="PT15M")),
             step("end", "Escalate", 405, "bpmn-end")]
    edges = [Edge("begin", "start", "wait", EdgeParams=EdgeParams(routing="orthogonal")),
             Edge("release", "wait", "end", EdgeParams=EdgeParams(routing="orthogonal"))]
    return Diagram(nodes, edges, id="review-window", title="Escalate after the review window")


def test_literal_timer_and_typed_workflow(tmp_path):
    assert "duration" in Discover("BpmnParams")["BpmnParams"]
    assert "BpmnParams" in Discover("Update")["Update"]
    original = timer_process()
    assert ValidateBpmn(original)["sequenceFlows"] == 2
    revised = Update(original, "wait", BpmnParams=BpmnParams(duration="PT45M"))
    assert original["nodes"][2]["metadata"]["bpmn"]["timerDuration"] == "PT15M"
    assert original["edges"] == revised["edges"]
    native = tmp_path / "timer.json"
    Save(revised, native)
    assert Open(native) == revised
    scope = {}
    exec(Code(revised), scope)
    assert scope["diagram"] == revised
    bpmn = tmp_path / "timer.bpmn"
    Export(revised, bpmn)
    ns = {"b": "http://www.omg.org/spec/BPMN/20100524/MODEL"}
    path = ".//b:intermediateCatchEvent/b:timerEventDefinition/b:timeDuration"
    assert ET.parse(bpmn).find(path, ns).text == "PT45M"
    imported = Import(bpmn)
    timer = next(n for n in imported["nodes"] if n["id"] == "wait")
    assert timer["NodeContentParams"]["kind"] == "bpmn-timer-catch"
    assert timer["metadata"]["bpmn"]["timerDuration"] == "PT45M"
    assert ValidateBpmn(imported) == ValidateBpmn(revised)
    text = bpmn.read_text(encoding="utf8")
    bpmn.write_text(text.replace("timeDuration", "timeCycle"), encoding="utf8")
    with pytest.raises(ValueError, match="Unsupported.*timeCycle"):
        Import(bpmn)


@pytest.mark.parametrize("duration", ["", "P", "PT", "P1DT", "PT0S", "P1M", "R/PT5M", "PT5M\n"])
def test_timer_rejects_non_literal_or_unsupported_duration(duration):
    with pytest.raises(ValueError, match="positive literal"):
        Update(timer_process(), "wait", BpmnParams=BpmnParams(duration=duration))


def test_typed_bpmn_applicability():
    node = Node("lane", BpmnParams=BpmnParams(role="lane"))
    assert node["metadata"]["bpmn"] == {"type": "lane"}
    gateway = Node("split", BpmnParams=BpmnParams(gateway_direction="Diverging", default_flow="fallback"))
    assert gateway["metadata"]["bpmn"] == {"gatewayDirection": "Diverging", "defaultFlow": "fallback"}
    edge = Edge("review", "split", "target", BpmnParams=BpmnParams(condition="approved = true"))
    assert edge["metadata"]["bpmn"] == {"condition": "approved = true"}
    with pytest.raises(ValueError, match="applicable BPMN"):
        Edge("wrong", "source", "target", BpmnParams=BpmnParams(duration="PT10M"))
    with pytest.raises(ValueError, match="positive literal"):
        Update(timer_process(), "start", BpmnParams=BpmnParams(duration="PT1M"))
