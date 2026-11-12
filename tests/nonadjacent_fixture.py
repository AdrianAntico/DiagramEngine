import math
import os
from pathlib import Path
from diagramengine import Diagram, Edge, EdgeParams, EditorParams, Export, MoveStep, Node, NodeParams, Open, Port, Save, Update, ViewportParams
root=Path(os.environ["DIAGRAMENGINE_EVIDENCE"])
p=[Port("in",side="left",direction="input",value_type="record"),
   Port("out",side="right",direction="output",value_type="record")]
def step(id,label,x,y=70,parent="lane"):
    return Node(id,label,NodeParams=NodeParams(x=x,y=y,width=110,height=55,parent=parent),ports=p)
def edge(id,source,target,label="",points=(),metadata=None):
    return Edge(id,source,target,label,EdgeParams=EdgeParams(routing="orthogonal",
        source_port="out",target_port="in",waypoints=points),metadata=metadata)
d=Diagram([
 Node("lane","Review lane",NodeParams=NodeParams(x=40,y=30,width=1100,height=190,shape="group")),
 step("start","Receive record",20), step(1,"Inspect observations",160),
 step("check","Validate fields",300),step("quality","Review quality",480),
 step("publish","Publish result",760),step("end","Archive result",930),
 step("peer","Preserve audit note",550,y=270,parent=None)
],[
 edge("a","start",1),edge("b",1,"check"),edge("c","check","quality"),
 edge("d","quality","publish","Accepted review"),edge("e","publish","end"),
 edge("off-lane","check","peer","Keep this route",[(510.25,185),(598.5,245)],
      {"zero":-0.0,"ulp":1.0000000000000002})
],id="nonadjacent-step",title="Reorder within a branching review",EditorParams=EditorParams(height=770,inspector=False),ViewportParams=ViewportParams(zoom=.85))
moved=MoveStep(d,1,"d")
assert [(e["id"],e["source"],e["target"]) for e in moved["edges"]]==[
 ("a","start","check"),("b",1,"publish"),("c","check","quality"),("d","quality",1),
 ("e","publish","end"),("off-lane","check","peer")]
assert moved["edges"][3]["label"]=="Accepted review"
authored=Update(d,"d",kind="edge",EdgeParams=EdgeParams(
    **{**d["edges"][3]["EdgeParams"],"label_offset_x":5,"label_offset_y":-0.0}))
authored_move=MoveStep(authored,1,"d")
assert authored_move["edges"][3]["EdgeParams"]["label_offset_x"]==5
assert math.copysign(1,authored_move["edges"][3]["EdgeParams"]["label_offset_y"])==-1
assert moved["edges"][-1]==d["edges"][-1]
assert math.copysign(1,moved["edges"][-1]["metadata"]["zero"])==-1
assert moved["nodes"][2]["NodeParams"]["x"]>d["nodes"][4]["NodeParams"]["x"]
assert all(n==m for i,(n,m) in enumerate(zip(d["nodes"],moved["nodes"])) if i!=2)
Save(d,root/"nonadjacent.json")
Save(moved,root/"nonadjacent-expected.json")
Export(d,root/"nonadjacent-python.html")
print("Existing MoveStep moved a nonadjacent step and kept every unrelated node and authored connector.")
