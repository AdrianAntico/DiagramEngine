"""Explicit transfer from one branch of a shared process into its sibling branch."""
import os
from pathlib import Path
from diagramengine import Diagram, Edge, EdgeParams, EditorParams, Export, MoveStep, Node, NodeParams, Port, Save, ViewportParams

root=Path(os.environ["DIAGRAMENGINE_EVIDENCE"])
ports=[Port("out",side="right",direction="output",value_type="record"),
       Port("in",side="left",direction="input",value_type="record")]
def step(identity,label,x,y,parent="workflow"):
    return Node(identity,label,NodeParams=NodeParams(x=x,y=y,width=110,height=55,parent=parent),ports=ports)
def edge(identity,source,target,pins=(),metadata=None):
    return Edge(identity,source,target,EdgeParams=EdgeParams(routing="orthogonal",source_port="out",target_port="in",
        waypoints=pins),metadata=metadata)

d=Diagram([
 Node("workflow","Shared validation workflow",NodeParams=NodeParams(shape="group",x=35,y=35,width=1080,height=342)),
 step("entry","Receive sample",20,137),
 step("prep-a","Prepare technical",210,70),
 step(1,"Inspect measurements",385,70),
 step("check-a","Verify technical",560,70),
 step("prep-b","Prepare quality",210,238),
 step("check-b","Verify quality",355,238),
 step("archive","Retain sample",895,137),
 step("note","Preserve audit data",720,410,None)
],[
 edge("entry-a","entry","prep-a"),
 edge("a-before","prep-a",1),
 edge("a-after",1,"check-a"),
 edge("archive-a","check-a","archive"),
 edge("entry-b","entry","prep-b"),
 edge("b-target","prep-b","check-b"),
 edge("archive-b","check-b","archive"),
 edge("authored","check-a","note",[(715.25,190),(800.5,370)],{"zero":-0.0,"ulp":1.0000000000000002})
],id="cross-branch",title="Move a step between declared branches",EditorParams=EditorParams(height=800,inspector=False),
   ViewportParams=ViewportParams(zoom=.85))
without_room=MoveStep(d,1,"b-target")
assert without_room["nodes"][3]["NodeParams"]["y"]==160
assert without_room["nodes"][6]==d["nodes"][6]
after=MoveStep(d,1,"b-target",make_room=True)
assert after["nodes"][3]["NodeParams"]["y"]==238
assert after["nodes"][6]["NodeParams"]["x"]>d["nodes"][6]["NodeParams"]["x"]
assert [n for i,n in enumerate(after["nodes"]) if i not in (3,6)]==[n for i,n in enumerate(d["nodes"]) if i not in (3,6)]
assert [(e["id"],e["source"],e["target"]) for e in after["edges"]]==[
 ("entry-a","entry","prep-a"),("a-before","prep-a","check-a"),("a-after",1,"check-b"),
 ("archive-a","check-a","archive"),("entry-b","entry","prep-b"),("b-target","prep-b",1),
 ("archive-b","check-b","archive"),("authored","check-a","note")]
assert after["edges"][-1]==d["edges"][-1]
Save(d,root/"cross-branch.json")
Save(without_room,root/"cross-branch-keep.json")
Save(after,root/"cross-branch-expected.json")
Export(d,root/"cross-branch-python.html")
print(after["nodes"][3]["NodeParams"]["x"],after["nodes"][6]["NodeParams"]["x"])
