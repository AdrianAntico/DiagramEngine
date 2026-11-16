"""Exercise the frozen tasks using the installed DiagramEngine Python API."""
from pathlib import Path
import json
import math
import sys
from time import perf_counter
from zipfile import ZipFile

from diagramengine import Diagram, Edge, EdgeParams, Export, Inspect, Node, NodeParams, Open, Port, Save, Update


def node(identity, label, x, y=120, **layout):
    return Node(identity, label, NodeParams=NodeParams(x=x, y=y, **layout))


def run(root):
    exact = {"zero": -0.0, "successor": math.nextafter(1.0, 2.0)}
    started = perf_counter()
    approval = Diagram(id="approval", title="Purchase approval", metadata=exact, nodes=[
        node("start", "Start", 20, shape="terminator"),
        node("submit", "Submit", 220),
        node("decision", "Approve?", 420, shape="diamond"),
        node("record", "Record approval", 620, 30),
        node("reject", "Send rejection notice", 620, 220),
        node("end", "End", 850, shape="terminator"),
    ], edges=[
        Edge("start-submit", "start", "submit"), Edge("submit-review", "submit", "decision"),
        Edge("accepted", "decision", "record", "Yes"), Edge("declined", "decision", "reject", "No"),
        Edge("record-end", "record", "end"), Edge("reject-end", "reject", "end"),
    ])
    topology = Diagram(id="architecture", title="Technical architecture", metadata=exact, nodes=[
        node("perimeter", "Network perimeter", 20, 30, shape="group", width=760, height=340),
        node("app", "Application", 250, 45, shape="group", parent="perimeter", width=430, height=220),
        Node("gateway", "Gateway", NodeParams=NodeParams(x=25, y=100, parent="perimeter"),
             ports=[Port(id="api", direction="output")]),
        Node("worker", "Worker", NodeParams=NodeParams(x=45, y=80, parent="app"),
             ports=[Port(id="request", side="left", direction="input"), Port(id="output", direction="output")]),
        Node("store", "Data store", NodeParams=NodeParams(x=880, y=135, shape="database"),
             ports=[Port(id="records", side="left", direction="input")]),
    ], edges=[
        Edge("gateway-worker", "gateway", "worker", "Request",
             EdgeParams=EdgeParams(source_port="api", target_port="request", routing="orthogonal")),
        Edge("worker-store", "worker", "store", "Write validated records",
             EdgeParams=EdgeParams(source_port="output", target_port="records", routing="orthogonal")),
    ])
    pipeline = Diagram(id="pipeline", title="Analytical pipeline", metadata=exact, nodes=[
        node("ingest", "Ingest", 20), node("validate", "Validate", 210, shape="diamond"),
        node("features", "Build features", 425), node("train", "Train", 635),
        node("registry", "Model output · revision 1", 845),
        node("reject", "Rejected records", 425, 295),
    ], edges=[
        Edge("inputs", "ingest", "validate", "Prepared observations"),
        Edge("validated", "validate", "features", "Valid"),
        Edge("invalid", "validate", "reject", "Rejected"),
        Edge("feature-data", "features", "train", "Feature table"),
        Edge("model", "train", "registry", "Model artifact"),
    ])
    result = {}
    for name, authored in (("approval", approval), ("architecture", topology), ("pipeline", pipeline)):
        first = root / (name + "-initial.json")
        Save(authored, first)
        reopened = Open(first)
        assert Inspect(reopened) == Inspect(authored)
        if name == "approval":
            revised = Update(reopened, target="reject", label="Send rejection notice and reason")
        elif name == "architecture":
            revised = Update(reopened, target="worker",
                             NodeParams=NodeParams(x=130,y=80,parent="app"))
        else:
            revised = Update(reopened, target="registry", label="Model output · revision 2")
        path = root / (name + ".json")
        Save(revised, path)
        value = Open(path)
        before, after = Inspect(reopened)["document"], Inspect(value)["document"]
        assert before["edges"] == after["edges"]
        assert after["metadata"]["successor"] == exact["successor"]
        assert math.copysign(1.0, after["metadata"]["zero"]) < 0
        assert Inspect(value) == Inspect(revised)
        if name == "architecture":
            nodes = {n["id"]:n for n in after["nodes"]}
            assert nodes["worker"]["NodeParams"]["x"] == 130
            assert nodes["worker"]["NodeParams"]["parent"] == "app" and nodes["app"]["NodeParams"]["parent"] == "perimeter"
            assert [n["id"] for n in nodes["worker"]["ports"]] == ["request","output"]
        deck = root / (name + ".pptx")
        Export(value, deck, format="pptx")
        with ZipFile(deck) as archive:
            slide = archive.read("ppt/slides/slide1.xml")
            assert b"<p:sp>" in slide and b"<p:cxnSp>" in slide
        result[name] = {"nodes":len(after["nodes"]), "edges":len(after["edges"]),
                        "exact_reopen":True, "native_shapes_and_connectors":True}
    return {"mode":"installed Python API", "wall_seconds":perf_counter()-started, "tasks":result}


if __name__ == "__main__":
    out = Path(sys.argv[1])
    out.mkdir(exist_ok=False)
    print(json.dumps(run(out),indent=2))
