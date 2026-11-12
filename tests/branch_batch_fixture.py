"""Export one declared process and an independently constructed native branch edit."""
import os
from pathlib import Path
from diagramengine import Diagram, Edge, EdgeParams, EditorParams, Export, Node, NodeParams, Open, Port, Save, Update

root = Path(os.environ["DIAGRAMENGINE_EVIDENCE"])
def ports(direction, maximum):
    return Port("out" if direction == "output" else "in",
                direction=direction, side="right" if direction == "output" else "left",
                value_type="record", max_connections=maximum)

def edge(identity, source, target, label, metadata=None):
    return Edge(identity, source, target, label, EdgeParams=EdgeParams(
        routing="orthogonal", source_port="out", target_port="in"), metadata=metadata)

d = Diagram([
    Node("entry", "Prepared record", NodeParams=NodeParams(x=70,y=140), ports=[ports("output",2)]),
    Node(1, "Technical review", NodeParams=NodeParams(x=365,y=55), ports=[ports("input",1),ports("output",1)]),
    Node("1", "Quality review", NodeParams=NodeParams(x=365,y=230), ports=[ports("input",1),ports("output",1)]),
    Node("archive", "Retained result", NodeParams=NodeParams(x=660,y=140), ports=[ports("input",2)])
], [edge("direct", "entry", "archive", "Current process", {"signed": -0.0, "exact": 1.0000000000000002})],
    id="declared-branch", title="Parallel review and shared result", EditorParams=EditorParams(height=720,inspector=False),
    metadata={"signed": -0.0, "exact": 1.0000000000000002})

branch = [
    edge("branch-technical","entry",1,"Technical path"),
    edge("branch-quality","entry","1","Quality path"),
    edge("join-technical",1,"archive","Technical result"),
    edge("join-quality","1","archive","Quality result")
]
planned = Update(d,edges=branch,remove_edges=["direct"])
assert planned["nodes"]==d["nodes"] and planned["edges"]==branch
Save(d,root/"branch-original.json")
Save(planned,root/"branch-planned.json")
Export(d,root/"branch-python.html")
