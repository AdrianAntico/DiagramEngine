from pathlib import Path
import os
from diagramengine import Diagram, Node, NodeParams, Edge, EdgeParams, EdgeStyleParams, EditorParams, Export, Save, Port
root=Path(os.environ["DIAGRAMENGINE_EVIDENCE"])
prefix=os.environ.get("DIAGRAMENGINE_PROBE_NAME","candidate")
nodes=[
    Node("group","Scientific validation",NodeParams=NodeParams(x=35,y=25,width=820,height=300,shape="group")),
    Node(1,"Prepared sample",NodeParams=NodeParams(x=30,y=130,width=100,height=65,parent="group"),
         ports=[Port("out",side="right",direction="output",value_type="sample")]),
    Node("1","Reviewed sample",NodeParams=NodeParams(x=680,y=130,width=100,height=65,parent="group"),
         ports=[Port("in",side="left",direction="input",value_type="sample")])
]
edge_style=EdgeStyleParams(font_family="Arial",font_size=15)
edges=[
    Edge("leading",1,"1","Prepared               observations     validated",
         EdgeParams=EdgeParams(routing="straight",source_port="out",target_port="in",label_offset_x=-114),
         EdgeStyleParams=edge_style,metadata={"zero":-0.0,"ulp":1.0000000000000002}),
    Edge("trailing",1,"1","Retained               measurements     confirmed",
         EdgeParams=EdgeParams(routing="straight",source_port="out",target_port="in",label_offset_x=114),
         EdgeStyleParams=edge_style,metadata={"zero":-0.0,"ulp":1.0000000000000002})
]
d=Diagram(nodes,edges,id="caption-footprint",title="Scientific verification captions",EditorParams=EditorParams(height=720,inspector=False))
Save(d,root/(prefix+".json"))
Export(d,root/(prefix+".html"))
