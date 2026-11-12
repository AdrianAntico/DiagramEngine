"""Installed shape discovery witness with an unrelated typed observation."""
from pathlib import Path
import os, sys
from diagramengine import Diagram, EditorParams, Export, Node, NodeParams, ThemeParams

root=Path(os.environ["DIAGRAMENGINE_EVIDENCE"])
prefix=sys.argv[1]
for mode in ("paper","ink"):
    data=Diagram([Node(7,"Prepared observation",NodeParams=NodeParams(x=20,y=30),
                       metadata={"zero":-0.0,"ulp":1.0000000000000002})],
                 id="stencil-search",title="Start a technical diagram",
                 ThemeParams=ThemeParams(mode=mode),EditorParams=EditorParams(inspector=False))
    Export(data,root/f"{prefix}-{mode}.html")
    if prefix=="candidate":
        Export(data,root/f"{prefix}-{mode}-reader.html",mode="reader")
