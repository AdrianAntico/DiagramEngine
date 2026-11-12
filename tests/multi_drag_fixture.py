from pathlib import Path
import os
from diagramengine import Diagram, Edge, EdgeParams, EditorParams, Export, Node, NodeParams, Port, Save, ViewportParams
root = Path(os.environ["DIAGRAMENGINE_EVIDENCE"])
prefix = os.environ.get("DIAGRAMENGINE_PROBE_NAME", "candidate-python")

def node(identity, label, x, y, width, height, parent=None, group=False, ports=()):
    return Node(identity, label, NodeParams=NodeParams(
        x=x, y=y, width=width, height=height, parent=parent,
        shape="group" if group else "roundrect"), ports=ports)

def typed_port(identity, direction):
    return Port(identity, side="right" if direction == "output" else "left",
                direction=direction, value_type="record")

def edge(identity, source, target, waypoints):
    return Edge(identity, source, target, EdgeParams=EdgeParams(
        routing="orthogonal", source_port="out", target_port="in", waypoints=waypoints),
        metadata={"zero": -0.0, "ulp": 1.0000000000000002})

note_position = (235, 4) if prefix.endswith("-autopan") else (865, 115)
out = typed_port("out", "output")
inp = typed_port("in", "input")
d = Diagram([
    node("intake", "Intake lane", 40, 60, 360, 200, group=True),
    node("review", "Review lane", 460, 60, 360, 200, group=True),
    node(1, "Prepared records", 25, 65, 100, 60, "intake", ports=[out]),
    node("1", "Validated records", 225, 65, 100, 60, "intake", ports=[inp, out]),
    node("analysis", "Analytical result", 25, 65, 100, 60, "review", ports=[inp, out]),
    node("archive", "Retained records", 225, 65, 100, 60, "review", ports=[inp]),
    node("note", "Quality checkpoint", *note_position, 150, 68)
], [
    edge("intake-route", 1, "1", [(180.25, 156), (240.75, 156)]),
    edge("review-route", "analysis", "archive", [(600.25, 156), (660.75, 156)]),
    edge("cross-lane", "1", "analysis", [(421.25, 200), (438.75, 200)])
], id="multi-drag-witness", title="Linked analytical lanes",
   EditorParams=EditorParams(height=680, inspector=False, guides=False),
   ViewportParams=ViewportParams(zoom=1))
Save(d, root / (prefix + ".json"))
Export(d, root / (prefix + ".html"))
