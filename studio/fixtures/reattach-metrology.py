"""Author an edit-ready calibration routing fixture using installed DiagramEngine."""
from pathlib import Path
import sys

from diagramengine import Diagram, Edge, EdgeParams, EdgeStyleParams, LayoutParams, Node, NodeParams, NodeStyleParams, Port, Save

MEASUREMENT = "calibration-result"

def instrument(identity, title, x, y, group, ports=(), **metadata):
    return Node(identity, title, NodeParams(x=x, y=y, width=212, height=76, parent=group),
                NodeStyleParams(font_size=17), ports=ports, metadata=metadata)

def output(label, capacity=1):
    return Port("result", label=label, direction="output", value_type=MEASUREMENT, max_connections=capacity)

def inlet(kind=MEASUREMENT):
    return Port("verify", side="left", label="Validation inlet", direction="input", value_type=kind, max_connections=1)

def lane(identity, title, x, color):
    return Node(identity, title, NodeParams(x=x, y=40, width=284, height=430, shape="group"),
                NodeStyleParams(fill=color, border_color="#45708d", font_size=20))

def main(path):
    nodes = [
        lane("recording", "Instrument recordings", 30, "#e7f5ff"),
        lane("verification", "Qualification gateways", 560, "#e4f7ef"),
        instrument("cryostat-a", "Cryostat A", 32, 82, "recording", [output("Reviewed calibration record", 1)]),
        instrument("cryostat-b", "Cryostat B", 32, 210, "recording", [output("Standby calibration record")]),
        instrument(42, "Qualification gateway", 32, 68, "verification", [inlet()]),
        instrument("42", "Qualification gateway", 32, 166, "verification", [inlet()]),
        instrument("occupied", "Reserved gateway", 32, 262, "verification", [inlet()]),
        instrument("wrong-type", "Status-only gateway", 32, 352, "verification", [inlet("status-event")]),
        instrument("locked", "Protected gateway", 592, 520, None, [inlet()], diagramStudioLayer="protected"),
    ]
    edges = [
        Edge(71, "cryostat-a", 42, "Traceable calibration result",
             EdgeParams(source_port="result", target_port="verify", routing="orthogonal", arrowhead="arrow",
                        label_offset_x=-0.0, label_offset_y=-11.25, waypoints=[(422.00000000000006, 160)]),
             EdgeStyleParams(color="#087f8c", width=3.5, font_size=17),
             metadata={"expected": 1.0000000000000002, "baseline": -0.0, "standard": "ITS-90"}),
        Edge("occupied-link", "cryostat-b", "occupied", "Reserved",
             EdgeParams(source_port="result", target_port="verify", routing="orthogonal")),
    ]
    layers = [
        {"id": "base", "name": "Base", "visible": True, "locked": False},
        {"id": "protected", "name": "Protected instruments", "visible": True, "locked": True},
    ]
    diagram = Diagram(nodes, edges, id="metrology-routing", title="Cryogenic metrology handoff",
                      LayoutParams=LayoutParams(fit_groups=False, snap=False), metadata={"diagramStudioLayers": layers})
    Save(diagram, path)

if __name__ == "__main__":
    main(Path(sys.argv[1]))
