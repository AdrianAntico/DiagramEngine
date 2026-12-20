"""Trace declared commissioning evidence with two parallel bench checks."""

import argparse
from dataclasses import asdict
import json
from pathlib import Path

from diagramengine import (
    BpmnDecision, BpmnParams, BpmnTaskTime, Diagram, Edge, EdgeParams,
    EdgeStyleParams, Export, Node, NodeContentParams, NodeParams,
    NodeStyleParams, Port, Save, ThemeParams, TraceBpmn,
)


def commissioning_release():
    lane_x, lane_y = 24, 22
    lane = Node(
        "commissioning", "Electrical commissioning",
        NodeParams=NodeParams(x=lane_x, y=lane_y, width=1490, height=490, shape="group"),
        NodeStyleParams=NodeStyleParams(fill="#EBF4F4", border_color="#ACC6C8", font_size=20, shadow=False),
        BpmnParams=BpmnParams(role="lane"),
    )
    sides = ("left", "right", "top", "bottom")
    ports = Port(id=sides, side=sides)

    def item(identity, label, kind, x, y, direction=None):
        shape, width, height = {
            "start": ("ellipse", 64, 64), "end": ("ellipse", 64, 64),
            "task": ("roundrect", 180, 64), "inclusive-gateway": ("diamond", 96, 78),
            "parallel-gateway": ("diamond", 82, 72),
        }[kind]
        metadata = None
        if kind != "task":
            origin = {"x": x + lane_x, "y": y + lane_y}
            left, top = (width - 164) // 2, -26
            if identity == "bench-fork":
                left, top = width + 8, (height - 22) // 2
            elif identity == "bench-join":
                left, top = -172, (height - 22) // 2
            bounds = {"x": origin["x"] + left, "y": origin["y"] + top, "width": 164, "height": 22}
            metadata = {"bpmn": {"label": {"origin": origin, "bounds": bounds}}}
        return Node(
            identity, label,
            NodeParams=NodeParams(x=x, y=y, width=width, height=height, shape=shape, parent="commissioning"),
            NodeStyleParams=NodeStyleParams(fill="#FFFFFF" if kind == "task" else "#CDECEA",
                            border_color="#2F706D", font_size=15, shadow=False),
            NodeContentParams=NodeContentParams(kind="bpmn-" + kind), ports=ports, metadata=metadata,
            BpmnParams=BpmnParams(gateway_direction=direction) if direction else None,
        )

    def wire(identity, source, target, label="", sides=("right", "left")):
        return Edge(
            identity, source, target, label,
            EdgeParams=EdgeParams(routing="orthogonal", source_port=sides[0], target_port=sides[1]),
            EdgeStyleParams=EdgeStyleParams(color="#285774", width=2.2, font_size=14),
        )

    nodes = [
        lane, item("request", "Open release", "start", 36, 103),
        item("scope", "Evidence scope", "inclusive-gateway", 161, 96, "Diverging"),
        item("configuration", "Review configuration", "task", 506, 103),
        item("bench-fork", "Start bench checks", "parallel-gateway", 340, 293, "Diverging"),
        item("current", "Test current limit", "task", 516, 226),
        item("interlock", "Test interlock", "task", 516, 369),
        item("bench-join", "Both checks recorded", "parallel-gateway", 788, 293, "Converging"),
        item("merge", "Evidence ready", "inclusive-gateway", 967, 96, "Converging"),
        item("witness", "Record release witness", "task", 1124, 103),
        item("released", "Close release", "end", 1390, 103),
    ]
    edges = [
        wire("open-scope", "request", "scope"),
        wire("configuration-evidence", "scope", "configuration", "Configuration records"),
        wire("bench-evidence", "scope", "bench-fork", "Bench checks", ("bottom", "left")),
        wire("current-check", "bench-fork", "current", sides=("top", "left")),
        wire("interlock-check", "bench-fork", "interlock", sides=("bottom", "left")),
        wire("current-recorded", "current", "bench-join", sides=("right", "top")),
        wire("interlock-recorded", "interlock", "bench-join", sides=("right", "bottom")),
        wire("bench-recorded", "bench-join", "merge", sides=("right", "bottom")),
        wire("configuration-recorded", "configuration", "merge"),
        wire("review-evidence", "merge", "witness"),
        wire("close-release", "witness", "released"),
    ]
    return Diagram(
        nodes, edges, id="commissioning-release", title="Commissioning release evidence",
        ThemeParams=ThemeParams(background="#F6F9FA", foreground="#17334A", accent="#286A6D"),
        metadata={"scope": "Illustrative declared commissioning review",
                  "observations": {"reference_offset": -0.0, "reference_limit": 1.0000000000000002}},
    )


def scenario(*selected):
    return {
        "decisions": [BpmnDecision("scope", selected)],
        "task_times": [BpmnTaskTime(task, milliseconds) for task, milliseconds in (
            ("configuration", 4000), ("current", 2500), ("interlock", 6500), ("witness", 1000),
        )],
    }


def write_example(destination):
    destination.mkdir()
    diagram = commissioning_release()
    settings = {
        "configuration": scenario("configuration-evidence"),
        "bench": scenario("bench-evidence"),
        "both": scenario("configuration-evidence", "bench-evidence"),
    }
    expected = {"configuration": 5000, "bench": 7500, "both": 7500}
    traces = {name: TraceBpmn(diagram, **arguments) for name, arguments in settings.items()}
    assert {name: (trace["status"], trace["elapsed_ms"]) for name, trace in traces.items()} == {
        name: ("completed", milliseconds) for name, milliseconds in expected.items()
    }
    Save(diagram, destination / "release.diagram.json")
    Export(diagram, destination / "release.html", mode="reader")
    Export(diagram, destination / "release.bpmn")
    Export(diagram, destination / "release.pptx")
    inputs = {name: {key: [asdict(value) for value in entries] for key, entries in options.items()}
              for name, options in settings.items()}
    for name, value in (("traces", traces), ("scenario-inputs", inputs)):
        (destination / (name + ".json")).write_text(json.dumps(value, indent=2) + "\n", encoding="utf8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    write_example(parser.parse_args().destination)
