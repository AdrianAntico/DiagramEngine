"""A two-connection path replacement with a separate supplied audit relationship."""
import math
import os
from pathlib import Path
from diagramengine import Diagram, Edge, EdgeParams, EditorParams, Export, Node, NodeParams, Port, Save, Update
root=Path(os.environ["DIAGRAMENGINE_EVIDENCE"])

def node(identity,label,x,y,ins=None,outs=None):
    ports=[]
    if ins is not None: ports.append(Port("in",side="left",direction="input",value_type="record",max_connections=ins))
    if outs is not None: ports.append(Port("out",side="right",direction="output",value_type="record",max_connections=outs))
    return Node(identity,label,NodeParams=NodeParams(x=x,y=y,width=135,height=60),ports=ports)

def edge(identity,source,target,label,points=(),metadata=None):
    return Edge(identity,source,target,label,EdgeParams=EdgeParams(
        routing="orthogonal",source_port="out",target_port="in",waypoints=points),metadata=metadata)

d=Diagram([
    node("entry","Prepared record",40,135,outs=2),
    node(1,"Technical review",340,40,1,1),
    node("1","Quality review",340,210,1,1),
    node("archive","Retained result",675,135,ins=2),
    node("legacy","Legacy review",340,125,1,1),
    node("audit","Audit evidence",40,325,outs=1),
    node("log","Independent log",675,325,ins=1),
],[
    edge(4,"entry","legacy","Original intake"),
    edge("4","legacy","archive","Original release"),
    edge("evidence","audit","log","Keep supplied audit",[(280.25,355),(520.5,355)],
         {"zero":-0.0,"ulp":1.0000000000000002})
],id="multi-link",title="Replace two declared process links",EditorParams=EditorParams(height=760,inspector=False),
   metadata={"signed":-0.0,"exact":1.0000000000000002})

new_edges=[
    edge("branch-technical","entry",1,"Technical path"),
    edge("branch-quality","entry","1","Quality path"),
    edge("join-technical",1,"archive","Technical result"),
    edge("join-quality","1","archive","Quality result")
]
after=Update(d,edges=new_edges,remove_edges=[4,"4"])
assert after["edges"]==[d["edges"][2],*new_edges] and after["nodes"]==d["nodes"]
assert math.copysign(1,after["edges"][0]["metadata"]["zero"])==-1
Save(d,root/"branch-original.json")
Save(after,root/"branch-planned.json")
Export(d,root/"branch-python.html")
