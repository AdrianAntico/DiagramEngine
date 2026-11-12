"""Prepared edit witness with separate typed identities and explicit route anchors."""
import os
from pathlib import Path
from diagramengine import Diagram, Edge, EdgeParams, EditorParams, Export, Node, NodeParams, Port, Save

root=Path(os.environ["DIAGRAMENGINE_EVIDENCE"])
source=Node(7,"Source signal",NodeParams=NodeParams(x=60,y=120,width=130,height=60),
            ports=[Port("out",side="right",direction="output",value_type="signal")],
            metadata={"zero":-0.0,"ulp":1.0000000000000002})
target=Node("7","Filtered signal",NodeParams=NodeParams(x=300,y=120,width=130,height=60),
            ports=[Port("in",side="left",direction="input",value_type="signal")])
overlay=Node("peer","Independent note",NodeParams=NodeParams(x=390,y=145,width=160,height=90,z_index=2),
             metadata={"note":"Separate supplied record"})
outside=Node("outside","Audit note",NodeParams=NodeParams(x=640,y=270,width=140,height=64))
edge=Edge("supplied",7,"7","Signal trace",EdgeParams=EdgeParams(routing="orthogonal",
          source_port="out",target_port="in",waypoints=[[220.25,150],[270.5,150]]),
          metadata={"zero":-0.0,"ulp":1.0000000000000002})
d=Diagram([source,target,overlay,outside],[edge],id="professional-edit",title="Edit a supplied signal flow",
          EditorParams=EditorParams(height=740,inspector=False,guides=True))
Save(d,root/"editor.json")
Export(d,root/"editor-python.html")
