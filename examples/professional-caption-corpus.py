"""Illustrative, labeled professional graph fixtures; no inferred analytical results.

The first four scenarios exercise development; the final three are held-out
workflow structures. Run against an installed package into an external folder.
"""
from pathlib import Path
import json
import sys
from diagramengine import Diagram, Edge, EdgeParams, EdgeStyleParams, Export, Node, NodeContentParams, NodeParams, Save


CASES = [
    ("business", ["Submit request", "Check policy", "Review budget", "Approve purchase", "Place order", "Record receipt"],
     ["Prepared request", "Policy outcome", "Supplied budget", "Approval record", "Order reference", "Correction request", "Audit record"]),
    ("architecture", ["Gateway", "Identity service", "Request router", "Worker pool", "Event store", "Audit service"],
     ["Declared request", "Verified identity", "Prepared job", "Stored event", "Audit event", "Retry response", "Monitoring record"]),
    ("pipeline", ["Source batch", "Schema check", "Prepared rows", "Transform step", "Published table", "Consumer"],
     ["Supplied batch", "Schema report", "Accepted rows", "Prepared output", "Dataset reference", "Refused input", "Lineage reference"]),
    ("scientific", ["Prepared sample", "Calibration record", "Measurement", "Quality review", "Supplied results", "Archive"],
     ["Sample identity", "Supplied calibration", "Recorded measurement", "Review decision", "Archival record", "Explicit recheck", "Provenance reference"]),
    ("organization", ["Program lead", "Operations team", "Research team", "Review board", "Delivery team", "Support team"],
     ["Declared reporting", "Research coordination", "Review request", "Delivery approval", "Support handoff", "Escalation", "Shared coordination"]),
    ("erd", ["Customer", "Account", "Order", "Order item", "Product", "Shipment"],
     ["Owns account", "Places order", "Contains item", "References product", "Ships order", "Account reference", "Fulfillment reference"]),
    ("nested", ["Intake", "Validate", "Queue", "Process", "Publish", "Observe"],
     ["Prepared payload", "Accepted input", "Queued task", "Prepared result", "Observed event", "Retry request", "Trace identity"]),
]


RELATIONSHIPS = {
    "business": [(0, 1), (1, 2), (2, 3), (3, 4), (4, 5), (4, 1), (0, 4)],
    "architecture": [(0, 1), (0, 2), (0, 3), (2, 4), (3, 4), (4, 5), (5, 0)],
    "pipeline": [(0, 1), (1, 2), (2, 3), (3, 4), (4, 5), (5, 2), (0, 5)],
    "scientific": [(0, 1), (0, 2), (1, 3), (2, 3), (3, 4), (4, 5), (5, 1)],
    "organization": [(0, 1), (0, 2), (1, 3), (1, 4), (2, 5), (3, 5), (4, 5)],
    "erd": [(0, 1), (0, 2), (2, 3), (3, 4), (2, 5), (1, 2), (5, 1)],
    "nested": [(0, 1), (1, 2), (2, 3), (3, 4), (4, 5), (4, 1), (0, 4)],
}


def make_case(name, labels, captions):
    nodes = []
    if name == "nested":
        nodes = [Node("left", "Preparation", NodeParams=NodeParams(x=0, y=0, width=620, height=540, shape="group")),
                 Node("inner", "Validation boundary", NodeParams=NodeParams(x=20, y=70, width=560, height=230, shape="group", parent="left")),
                 Node("right", "Delivery", NodeParams=NodeParams(x=720, y=0, width=620, height=540, shape="group"))]
    for i, label in enumerate(labels):
        parent = None
        x, y = (i % 3) * 310, (i // 3) * 190
        if name == "pipeline":
            x, y = i * 290, 0
        elif name == "scientific":
            x, y = [(0, 140), (330, 0), (330, 280), (660, 140), (990, 140), (1320, 140)][i]
        elif name == "organization":
            x, y = [(310, 0), (0, 170), (620, 170), (0, 340), (310, 340), (620, 340)][i]
        if name == "nested":
            parent = "inner" if i < 2 else "left" if i == 2 else "right"
            x, y = (i % 2) * 270 + 15, 70 if i < 2 else 350 if i == 2 else 90 + (i-3)*145
        content = NodeContentParams(kind="erd-entity", details="id: supplied identity\nreference: declared relationship") if name == "erd" else NodeContentParams()
        nodes.append(Node(i, label, NodeParams=NodeParams(x=x, y=y, width=230, height=100, parent=parent), NodeContentParams=content))
    relationships = RELATIONSHIPS[name]
    edges = [Edge("relationship-" + str(i), source, target, captions[i],
                  EdgeParams=EdgeParams(routing="orthogonal"), EdgeStyleParams=EdgeStyleParams(font_size=17))
             for i, (source, target) in enumerate(relationships)]
    return Diagram(nodes, edges, id="caption-" + name, title="Illustrative " + name + " workflow",
                   metadata={"fixture": "prepared illustrative relationships", "zero": -0.0, "ulp": 1.0000000000000002})


if __name__ == "__main__":
    root = Path(sys.argv[1])
    root.mkdir(parents=True, exist_ok=False)
    manifest = []
    for i, (name, labels, captions) in enumerate(CASES):
        folder = root / name
        folder.mkdir()
        diagram = make_case(name, labels, captions)
        Save(diagram, folder / "diagram.json")
        Export(diagram, folder / "diagram.html")
        manifest.append({"case": name, "partition": "development" if i < 4 else "held-out", "nodes": len(diagram["nodes"]), "connections": len(diagram["edges"])})
    (root / "MANIFEST.json").write_text(json.dumps(manifest, indent=2), encoding="utf8")
