from diagramengine import *

diagram = Diagram(
    id="architecture", title="From supplied inputs to a reviewed report",
    nodes=[
        Node("system", "ANALYTICAL WORKSPACE", NodeParams=NodeParams(x=20,y=30,width=850,height=340,shape="group")),
        Node(1,"Prepared data",NodeParams=NodeParams(x=35,y=95,parent="system"),ports=[Port(id="out",side="right",direction="output",label="rows")],metadata={"scope":"Supplied observations; no inference", "witness":"1.0000000000000002"}),
        Node("1","Review & transform",NodeParams=NodeParams(x=330,y=95,parent="system"),NodeStyleParams=NodeStyleParams(fill="#e5f4f3",color="#203448")),
        Node("report","Reviewed report",NodeParams=NodeParams(x=625,y=95,parent="system")),
        Node("note","Declared relationships only.\nDiagramEngine does not execute this workflow.",NodeParams=NodeParams(x=160,y=410,width=450,height=70,shape="note"),NodeStyleParams=NodeStyleParams(fill="#fff5d5",font_size=12)),
    ],
    edges=[
        Edge("prepare",1,"1","supplied rows",EdgeParams=EdgeParams(source_port="out",routing="orthogonal")),
        Edge("publish","1","report","reviewed",EdgeParams=EdgeParams(routing="orthogonal")),
    ],
    ViewportParams=ViewportParams(x=15,y=25,zoom=0.85),
)

if __name__ == "__main__":
    Export(diagram,"architecture.html")
    Save(diagram,"architecture.json")
