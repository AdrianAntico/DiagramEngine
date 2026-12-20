"""Illustrative manufacturing release evidence with independently selectable checks."""

import argparse
from dataclasses import asdict
import json
from pathlib import Path

from diagramengine import (BpmnDecision, BpmnParams, BpmnTaskTime, Diagram, Edge, EdgeParams,
                           EdgeStyleParams, Export, Node, NodeContentParams, NodeParams,
                           NodeStyleParams, Port, Save, ThemeParams, TraceBpmn)


def manufacturing_release():
    group = Node("release", "Manufacturing release evidence",
                 NodeParams=NodeParams(x=22, y=28, width=1460, height=480, shape="group"),
                 NodeStyleParams=NodeStyleParams(fill="#EDF3F8", border_color="#A9BDCD", font_size=20, shadow=False),
                 BpmnParams=BpmnParams(role="lane"))
    sides = ("left", "right", "top", "bottom")
    port_records = Port(id=sides, side=sides)

    def item(identity, label, kind, x, y, direction=None):
        shape, width, height = {
            "start": ("ellipse", 66, 66), "end": ("ellipse", 66, 66),
            "task": ("roundrect", 177, 62), "inclusive-gateway": ("diamond", 108, 84),
        }[kind]
        metadata = None
        if kind in ("start","end","inclusive-gateway"):
            left, top = (-44, -18) if identity in ("instrument","measured") else ((width-112)//2, -24)
            origin = {"x":x+22,"y":y+28}
            metadata = {"bpmn":{"label":{"origin":origin,
                        "bounds":{"x":origin["x"]+left,"y":origin["y"]+top,"width":112,"height":22}}}}
        return Node(identity, label, NodeParams=NodeParams(x=x, y=y, width=width, height=height, shape=shape, parent="release"),
                    NodeStyleParams=NodeStyleParams(fill="#FFFFFF" if kind=="task" else "#D3EFE7", border_color="#367A75",
                                    font_size=16, shadow=False),
                    NodeContentParams=NodeContentParams(kind="bpmn-"+kind), ports=port_records, metadata=metadata,
                    BpmnParams=BpmnParams(gateway_direction=direction) if direction else None)

    def link(identity, source, target, caption="", ports=("right","left")):
        return Edge(identity, source, target, caption,
                    EdgeParams=EdgeParams(routing="orthogonal", source_port=ports[0], target_port=ports[1]),
                    EdgeStyleParams=EdgeStyleParams(color="#31607A", width=2.5, font_size=15))

    nodes = [group, item("start","Open","start",40,80),
        item("scope","Scope","inclusive-gateway",186,71,"Diverging"),
        item("batch","Review batch record","task",441,82),
        item("instrument","Sensors","inclusive-gateway",341,246,"Diverging"),
        item("thermal","Review thermal trace","task",550,176),
        item("vibration","Review vibration trace","task",550,358),
        item("measured","Gather","inclusive-gateway",820,246,"Converging"),
        item("ready","Ready","inclusive-gateway",1005,71,"Converging"),
        item("record","Record decision","task",1165,82),
        item("end","Close","end",1371,80)]
    edges = [
        link("open","start","scope"), link("batch-check","scope","batch","Batch record"),
        link("sensor-check","scope","instrument","Sensor traces",("bottom","left")),
        link("thermal-check","instrument","thermal","Thermal",("top","left")),
        link("vibration-check","instrument","vibration","Vibration",("bottom","left")),
        link("thermal-ready","thermal","measured",ports=("right","top")),
        link("vibration-ready","vibration","measured",ports=("right","bottom")),
        link("sensors-ready","measured","ready",ports=("right","bottom")),
        link("batch-ready","batch","ready"), link("review","ready","record"), link("close","record","end"),
    ]
    return Diagram(nodes, edges, id="manufacturing-release", title="Manufacturing release evidence",
                   ThemeParams=ThemeParams(background="#F7FAFD", foreground="#143148", accent="#285B71"),
                   metadata={"scope":"Illustrative supplied release scenario",
                             "observations":{"reference_offset":-0.0, "reference_limit":1.0000000000000002}})


def scenario(*outer, sensors=()):
    decisions = [BpmnDecision("scope", outer)]
    if sensors:
        decisions.append(BpmnDecision("instrument", sensors))
    timings = [BpmnTaskTime(task, duration) for task, duration in
               [("batch", 6000), ("thermal", 2000), ("vibration", 4500), ("record", 1000)]]
    return dict(decisions=decisions, task_times=timings)


def write_example(destination):
    destination.mkdir()
    diagram = manufacturing_release()
    Save(diagram, destination/"release.diagram.json")
    Export(diagram, destination/"release.html", mode="reader")
    Export(diagram, destination/"release.pptx")
    Export(diagram, destination/"release.bpmn")
    inputs = {
        "batch": scenario("batch-check"),
        "sensor": scenario("sensor-check", sensors=("thermal-check","vibration-check")),
        "both": scenario("sensor-check","batch-check", sensors=("thermal-check",)),
    }
    traces = {name:TraceBpmn(diagram, **settings) for name, settings in inputs.items()}
    assert {name:trace["elapsed_ms"] for name,trace in traces.items()} == {"batch":7000,"sensor":5500,"both":7000}
    (destination/"traces.json").write_text(json.dumps(traces, indent=2)+"\n", encoding="utf8")
    scenario_inputs = {name:{key:[asdict(item) for item in values] for key,values in settings.items()}
                       for name,settings in inputs.items()}
    (destination/"scenario-inputs.json").write_text(json.dumps(scenario_inputs,indent=2)+"\n", encoding="utf8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    write_example(parser.parse_args().destination)
