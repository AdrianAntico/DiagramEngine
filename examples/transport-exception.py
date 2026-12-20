"""Review two declared ways to recover a disrupted shipment."""

import argparse
from dataclasses import asdict
import json
from pathlib import Path

from diagramengine import (
    BpmnDecision, BpmnParams, BpmnTaskTime, Diagram, Edge, EdgeParams, Export,
    Node, NodeContentParams, NodeParams, NodeStyleParams, Port, Save, ThemeParams, TraceBpmn,
)


def transport_exception():
    container = Node("dispatch", "Shipment recovery", NodeParams=NodeParams(x=24, y=24, width=1450,
                     height=485, shape="group"), BpmnParams=BpmnParams(role="lane"))
    sides = ("left", "right", "top", "bottom")
    ports = Port(id=sides, side=sides)

    def shape(identity, label, kind, x, y, direction=None):
        if kind == "task":
            geometry, width, height = "roundrect", 174, 64
        elif kind in ("start", "end"):
            geometry, width, height = "ellipse", 56, 56
        else:
            geometry, width, height = "diamond", 90, 74
        return Node(identity, label, NodeParams=NodeParams(shape=geometry, x=x, y=y,
                    width=width, height=height, parent="dispatch"),
                    NodeContentParams=NodeContentParams(kind="bpmn-"+kind), ports=ports,
                    NodeStyleParams=NodeStyleParams(fill="#FFFFFF" if kind == "task" else "#DCF1E9",
                                                    border_color="#226351", font_size=15, shadow=False),
                    BpmnParams=BpmnParams(gateway_direction=direction) if direction else None)

    def flow(identity, source, target, label="", ends=("right", "left")):
        return Edge(identity, source, target, label, EdgeParams=EdgeParams(
                    routing="orthogonal", source_port=ends[0], target_port=ends[1]))

    nodes = [
        container, shape("open", "Open exception", "start", 38, 121),
        shape("scope", "Required checks", "inclusive-gateway", 151, 112, "Diverging"),
        shape("records", "Check shipment records", "task", 470, 117),
        shape("carrier", "Recovery route", "gateway", 330, 300, "Diverging"),
        shape("road", "Confirm road transfer", "task", 498, 241),
        shape("rail", "Confirm rail transfer", "task", 498, 381),
        shape("route-ready", "Route confirmed", "gateway", 757, 300, "Converging"),
        shape("join", "Checks ready", "inclusive-gateway", 946, 112, "Converging"),
        shape("issue", "Issue recovery plan", "task", 1112, 117),
        shape("close", "Plan issued", "end", 1361, 121),
    ]
    edges = [
        flow("start-review", "open", "scope"),
        flow("verify-records", "scope", "records", "Records"),
        flow("verify-route", "scope", "carrier", "Carrier", ("bottom", "left")),
        flow("take-road", "carrier", "road", "Road", ("top", "left")),
        flow("take-rail", "carrier", "rail", "Rail", ("bottom", "left")),
        flow("road-ready", "road", "route-ready", ends=("right", "top")),
        flow("rail-ready", "rail", "route-ready", ends=("right", "bottom")),
        flow("route-checked", "route-ready", "join", ends=("right", "bottom")),
        flow("records-checked", "records", "join"),
        flow("prepare-plan", "join", "issue"),
        flow("finish", "issue", "close"),
    ]
    return Diagram(nodes, edges, id="transport-exception", title="Transport exception review",
                   ThemeParams=ThemeParams(background="#F6FAF9", foreground="#183B3B", accent="#226351"),
                   metadata={"scope": "Illustrative declared transport recovery workflow",
                             "observations": {"reference_offset": -0.0, "reference_limit": 1.0000000000000002}})


def scenario(route):
    return dict(decisions=[BpmnDecision("scope", ["verify-records", "verify-route"]),
                           BpmnDecision("carrier", [route])],
                task_times=[BpmnTaskTime(task, ms) for task, ms in
                            (("records", 4800), ("road", 2100), ("rail", 6800), ("issue", 900))])


def write_example(destination):
    destination.mkdir()
    document = transport_exception()
    options = {mode: scenario("take-" + mode) for mode in ("road", "rail")}
    traces = {mode: TraceBpmn(document, **inputs) for mode, inputs in options.items()}
    assert {mode: trace["elapsed_ms"] for mode, trace in traces.items()} == {"road": 5700, "rail": 7700}
    Save(document, destination / "release.diagram.json")
    Export(document, destination / "release.html", mode="reader")
    Export(document, destination / "release.bpmn")
    Export(document, destination / "release.pptx")
    inputs = {mode: {key: [asdict(item) for item in items] for key, items in values.items()}
              for mode, values in options.items()}
    for name, value in (("traces", traces), ("scenario-inputs", inputs)):
        (destination / (name + ".json")).write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    write_example(parser.parse_args().destination)
