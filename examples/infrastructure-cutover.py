"""Prepare an editable infrastructure cutover and trace two declared outcomes."""

from __future__ import annotations

from dataclasses import asdict
import argparse
import json
from pathlib import Path

from diagramengine import (BpmnDecision, BpmnParams, BpmnTaskTime, Diagram, Edge, EdgeParams,
                           EdgeStyleParams, Export, Node, NodeContentParams, NodeParams,
                           NodeStyleParams, Port, Save, ThemeParams, TraceBpmn)


GATEWAY = dict(split="Diverging", join="Converging", decision="Diverging")
PORTS = [Port("left",side="left"),Port("right",side="right"),
         Port("top",side="top"),Port("bottom",side="bottom")]


def infrastructure_cutover():
    def lane(identity, title, y, height):
        return Node(identity,title,NodeParams=NodeParams(x=10,y=y,width=1460,height=height,shape="group"),
                    NodeStyleParams=NodeStyleParams(fill="#E5ECF7",border_color="#A3B2C5",font_size=20,shadow=False),
                    BpmnParams=BpmnParams(role="lane"))

    def item(identity, label, kind, x, y, parent):
        shape,width,height = {
            "bpmn-start":("ellipse",64,64),"bpmn-end":("ellipse",64,64),
            "bpmn-timer-catch":("ellipse",66,66),
            "bpmn-gateway":("diamond",110,86),
            "bpmn-parallel-gateway":("diamond",76,76),
            "bpmn-task":("roundrect",180,64),
        }[kind]
        return Node(identity,label,NodeParams=NodeParams(x=x,y=y,width=width,height=height,shape=shape,parent=parent),
                    NodeStyleParams=(NodeStyleParams(fill="#FDFEFE",border_color="#365F90",font_size=17,shadow=False)
                 if kind=="bpmn-task" else NodeStyleParams(fill="#D3F3EE",border_color="#256C69",
                                                           font_size=15,shadow=False)),
                    NodeContentParams=NodeContentParams(kind=kind),ports=PORTS,
                    BpmnParams=(BpmnParams(gateway_direction=GATEWAY.get(identity),
                           duration="PT4.250S" if identity=="window" else None,
                           default_flow="hold-route" if identity=="decision" else None) if identity in GATEWAY or identity=="window" else None))

    def link(id, source, target, label="", sides=("right","left"), condition=None, dash="solid", routing="orthogonal"):
        return Edge(id,source,target,label, EdgeParams=EdgeParams(routing=routing,source_port=sides[0],target_port=sides[1]),
                    EdgeStyleParams=EdgeStyleParams(color="#345F86",width=2,font_size=16,dash=dash),
                    BpmnParams=BpmnParams(condition=condition) if condition is not None else None)

    nodes = [lane("control","Change control",16,260), lane("verification","Independent checks",286,200),
        item("start","Open","bpmn-start",28,105,"control"),
        item("preflight","Verify inventory","bpmn-task",126,105,"control"),
        item("split","","bpmn-parallel-gateway",354,99,"control"),
        item("observe","Observe telemetry","bpmn-task",537,105,"control"),
        item("join","","bpmn-parallel-gateway",785,99,"control"),
        item("decision","Go?","bpmn-gateway",917,94,"control"),
        item("apply","Apply cutover","bpmn-task",1090,59,"control"),
        item("hold","Retain current state","bpmn-task",1090,166,"control"),
        item("end","Close","bpmn-end",1374,105,"control"),
        item("window","","bpmn-timer-catch",361,92,"verification"),
        item("audit","Review approval","bpmn-task",537,94,"verification")]
    edges = [
        link("start-preflight","start","preflight",routing="straight"),
        link("preflight-split","preflight","split",routing="straight"),
        link("split-observe","split","observe"),link("split-window","split","window",sides=("bottom","top")),
        link("observe-join","observe","join"),link("window-audit","window","audit"),
        link("audit-join","audit","join",sides=("right","bottom")),
        link("join-decision","join","decision"),
        link("apply-route","decision","apply","Proceed",sides=("top","left"),condition="operator_selects_proceed"),
        link("hold-route","decision","hold","Hold",sides=("bottom","left"),dash="dashed"),
        link("apply-end","apply","end",sides=("right","top")),
        link("hold-end","hold","end",sides=("right","bottom")),
    ]
    return Diagram(nodes,edges,id="infrastructure-cutover",title="Infrastructure cutover review",
                   ThemeParams=ThemeParams(background="#F7F9FD",foreground="#102944",accent="#336497"),
                   metadata={"scope":"prepared engineering scenario","observations":{"offset":-0.0,"next":1.0000000000000002}})


def scenario(flow):
    choices=(BpmnDecision("decision",(flow,)),)
    task_times=tuple(BpmnTaskTime(task,time) for task,time in [
        ("preflight",2000),("observe",6500),("audit",1000),("apply",1500),("hold",1000)])
    return choices,task_times


def write_example(folder):
    folder.mkdir()
    diagram=infrastructure_cutover()
    Save(diagram,folder/"cutover.diagram.json")
    Export(diagram,folder/"cutover.html",mode="reader")
    Export(diagram,folder/"cutover.pptx")
    Export(diagram,folder/"cutover.bpmn")
    traces={}
    for flow,finish in [("apply-route",10000),("hold-route",9500)]:
        choices,times=scenario(flow)
        result=TraceBpmn(diagram,decisions=choices,task_times=times)
        assert result["status"]=="completed" and result["elapsed_ms"]==finish
        traces[flow]={"choices":[asdict(choice) for choice in choices],
                      "task_times":[asdict(timing) for timing in times],"result":result}
    (folder/"scenarios.json").write_text(json.dumps(traces,indent=2)+"\n",encoding="utf8")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination",type=Path)
    write_example(parser.parse_args().destination)
