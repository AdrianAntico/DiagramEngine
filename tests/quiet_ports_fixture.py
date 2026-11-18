"""Prepared interaction witness; use an installed DiagramEngine package."""
from pathlib import Path
import sys
from diagramengine import Diagram, Node, NodeParams, Port, Save, Render

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
diagram = Diagram([
    Node(1, "Prepared source", NodeParams=NodeParams(x=50, y=100),
         ports=[Port("named", label="Signal", side="bottom", direction="output", value_type="signal")]),
    Node("1", "Prepared target", NodeParams=NodeParams(x=550, y=100, shape="ellipse")),
    Node("support", "Independent supplied unit", NodeParams=NodeParams(x=300, y=330)),
], id="quiet-ports", metadata={"zero": -0.0, "ulp": 1.0000000000000002})
Save(diagram, out / "diagram.json")
(out / "python.html").write_text(str(Render(diagram)), encoding="utf-8")
