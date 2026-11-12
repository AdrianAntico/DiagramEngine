from pathlib import Path
import math
import sys
from diagramengine import Code, Diagram, Edge, EdgeParams, Export, Node, NodeParams, NodeStyleParams, Open, Port, ReplaceShape, Save, ThemeParams

stencils = ("terminator", "input-output", "subprocess", "internal-storage", "preparation", "off-page")

def fixture():
    names = ("Start audit", "Read dataset", "Validate batch", "Store result", "Prepare report", "Next workflow")
    nodes = [
        Node(id, label, NodeParams=NodeParams(x=55+250*(i%3), y=80+220*(i//3), shape=id),
             NodeStyleParams=NodeStyleParams(border_color="#2192ab"),
             ports=[Port("in", side="left", direction="input", value_type="Observation", offset=.35),
                    Port("out", side="right", direction="output", value_type="Observation", offset=.65)],
             metadata={"ulp":1.0000000000000002,"zero":-0.0})
        for i,(id,label) in enumerate(zip(stencils,names))
    ]
    edges = [
        Edge("link-"+str(i),stencils[i],stencils[j],EdgeParams=EdgeParams(routing="orthogonal",source_port="out",target_port="in"))
        for i,j in [(0,1),(1,2),(3,4),(4,5)]
    ]
    return Diagram(nodes,edges,id="flowchart-stencils",title="Prepared-data flowchart",ThemeParams=ThemeParams(mode="ink"))

def main(out):
    d=fixture()
    Save(d,out/"stencils-python.json")
    assert Open(out/"stencils-python.json")==d
    for mode in ("concise","complete"):
        ns={}
        exec(Code(d,mode=mode),ns)
        assert ns["diagram"]==d
        assert math.copysign(1,ns["diagram"]["nodes"][0]["metadata"]["zero"])==-1
    revised=ReplaceShape(d,"input-output","off-page")
    assert revised["edges"]==d["edges"]
    assert revised["nodes"][1]["NodeParams"]["shape"]=="off-page"
    Export(d,out/"stencils-python.html")
    Export(d,out/"stencils-python.pptx")
    (out/"stencils-python.R").write_text(Code(d,"r"),encoding="utf8")
    print("Six flowchart stencils: native Save/Open, both code modes and attached shape replacement")

if __name__=="__main__":
    main(Path(sys.argv[1]))
