import os
from pathlib import Path
from diagramengine import Diagram, Edge, EdgeParams, EditorParams, Export, Node, NodeParams, Save
root=Path(os.environ["DIAGRAMENGINE_EVIDENCE"])
prefix=os.environ.get("DIAGRAMENGINE_PROBE_NAME","candidate")
def item(identity,label,x,y,width,height,parent=None,shape="roundrect",metadata=None):
    return Node(identity,label,NodeParams=NodeParams(x=x,y=y,width=width,height=height,parent=parent,shape=shape),metadata=metadata)
for blocked in (False,True):
    nodes=[
        item("outer","Analytical workflow",40,20,560,275,shape="group"),
        item("inner","Validation lane",40,70,320,190,"outer","group"),
        item(1,"Confirm units\nCheck types\nReview drift\nValidate rows\nDocument limits",35,95,150,55,"inner",metadata={"zero":-0.0,"ulp":1.0000000000000002}),
        item("1","Reviewed result",390,110,120,70,"outer"),
        item("peer","Independent peer",670,55,170,92)
    ]
    if blocked:nodes.append(item("obstacle","Fixed downstream lane",45,307,550,82,shape="group"))
    edge=Edge("scientific",1,"1","Verified input",EdgeParams=EdgeParams(routing="orthogonal",waypoints=[[292.25,222],[395.5,222]]),
              metadata={"zero":-0.0,"ulp":1.0000000000000002})
    d=Diagram(nodes,[edge],id="label-containment",title="Nested validation workflow",EditorParams=EditorParams(height=740,inspector=False))
    name=prefix+("-blocked" if blocked else "-clear")
    Save(d,root/(name+".json"))
    Export(d,root/(name+".html"))
