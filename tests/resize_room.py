
from pathlib import Path
import math
import sys
from diagramengine import Diagram, Edge, EdgeParams, Export, Node, NodeParams, Open, Port, ResizeNode, Save

def fixture():
    nodes = [
        Node("region", "Review lane", NodeParams=NodeParams(x=30,y=24,width=650,height=410,shape="group")),
        Node(1, "Expand review", NodeParams=NodeParams(x=40,y=90,parent="region"),
             ports=[Port("out",side="right",direction="output",value_type="Observation")],
             metadata={"zero":-0.0,"ulp":1.0000000000000002}),
        Node("1", "Affected peer", NodeParams=NodeParams(x=270,y=90,parent="region"),
             ports=[Port("in",side="left",direction="input",value_type="Observation")]),
        Node("fixed", "Unrelated peer", NodeParams=NodeParams(x=500,y=250,width=100,parent="region")),
    ]
    return Diagram(nodes,[Edge("handoff",1,"1","Supplied link",EdgeParams=EdgeParams(
        source_port="out",target_port="in",routing="orthogonal",label_offset_x=12.5,
        waypoints=[(260,60),(450,60)]))],id="resize-room",title="Regional review")

def refusal(fn, fragment):
    try:
        fn()
    except ValueError as exc:
        assert fragment in str(exc),exc
    else:
        raise AssertionError("Expected refusal")

def main(root):
    original=fixture()
    resized=ResizeNode(original,1,300,90,make_room=True,fixed=["fixed"])
    assert resized["nodes"][1]["NodeParams"]["width"]==300
    assert resized["nodes"][2]["NodeParams"]["x"]==380
    assert resized["nodes"][3]==original["nodes"][3]
    assert resized["edges"]==original["edges"]
    assert math.copysign(1,resized["nodes"][1]["metadata"]["zero"])==-1
    assert resized["nodes"][1]["metadata"]["ulp"].hex()=="0x1.0000000000001p+0"
    direct=ResizeNode(original,1,300,90)
    assert direct["nodes"][2]==original["nodes"][2]
    refusal(lambda:ResizeNode(original,1,300,90,make_room=True,fixed=["1"]),"fixed sibling")
    refusal(lambda:ResizeNode(original,1,620,90,make_room=True),"does not fit")
    refusal(lambda:ResizeNode(original,"region",300,200,make_room=True),"clip its existing children")
    path=root/"resize-before.json"
    Save(original,path)
    Save(resized,root/"resize-after.json")
    assert Open(root/"resize-after.json")==resized
    Export(original,root/"resize-python.html")
    print("Resize: one colliding sibling moved, all authored links and pinned peer retained")

if __name__=="__main__":
    main(Path(sys.argv[1]))
