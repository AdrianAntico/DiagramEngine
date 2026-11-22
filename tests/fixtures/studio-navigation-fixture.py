"""Generate paired navigation and linked-publication inputs using installed Python."""

import argparse
from pathlib import Path

from diagramengine import Diagram, Edge, EdgeParams, Node, NodeParams, Port, Save, ViewportParams


def build(size, lock_region=False):
    tenants = ["North", "South", "East", "West", "Central"]
    roles = ["Collection", "Validation"]
    nodes, edges = [], []
    per_area = (size - 15) // len(tenants)
    remaining = (size - 15) % len(tenants)
    ports = [Port("events-in", side="left", direction="input", value_type="telemetry"),
             Port("events-out", side="right", direction="output", value_type="telemetry")]

    def connect(identity, source, target, label):
        edges.append(Edge(identity, source, target, label, EdgeParams=EdgeParams(
            source_port="events-out", target_port="events-in", routing="orthogonal")))

    for i, area in enumerate(tenants):
        group_id = f"area-{i}"
        count = per_area + (i < remaining)
        nodes.append(Node(group_id, area + " region", NodeParams=NodeParams(
            x=(i % 3) * 1280, y=(i // 3) * 1700, width=1180, height=1580, shape="group"),
            metadata={"source_key": f"regions/{area.lower()}"}))
        endpoints = []
        for j, role in enumerate(roles):
            child_id = f"{group_id}-{j}"
            nodes.append(Node(child_id, role, NodeParams=NodeParams(
                x=25, y=55 + j * 740, width=1120, height=700, shape="group", parent=group_id)))
            number = count // 2 + (j == 0 and count % 2)
            ids = []
            labels = ["Intake", "Normalize", "Audit ledger", "Reconcile", "Persist"]
            for k in range(number):
                identity = 1 if (i, j, k) == (0, 1, 0) else "1" if (i, j, k) == (0, 1, 1) else f"{child_id}-{k}"
                label = labels[k % len(labels)] if k < len(labels) else f"{labels[k % len(labels)]} {k + 1}"
                nodes.append(Node(identity, label, ports=ports, NodeParams=NodeParams(
                    x=26 + (k % 7) * 154, y=56 + (k // 7) * 78, width=136, height=56, parent=child_id),
                    metadata={"precision": [-0.0, 1.0000000000000002], "feed": f"{area.lower()}/{role.lower()}/{k}"}))
                ids.append(identity)
                if k:
                    connect(f"link-{child_id}-{k}", ids[-2], identity, "Events" if k == 1 else "")
            endpoints.append((ids[0], ids[-1]))
        connect(f"handoff-{i}", endpoints[0][1], endpoints[1][0], f"{area} validation handoff")
        if i == 0:
            north = endpoints[1][1]
        elif i == 1:
            connect("regional-bridge", north, endpoints[0][0], "North to South relay")

    assert len(nodes) == size
    metadata = {}
    if lock_region:
        metadata["diagramStudioLayers"] = [
            {"id": "base", "name": "Base", "visible": True, "locked": False},
            {"id": "reviewed", "name": "Reviewed", "visible": True, "locked": True},
        ]
        next(node for node in nodes if node["id"] == "area-3")["metadata"]["diagramStudioLayer"] = "reviewed"
    suffix = "-locked" if lock_region else ""
    return Diagram(nodes, edges, id=f"telemetry-navigation-{size}{suffix}", title="Regional telemetry operations",
                   metadata=metadata,
                   ViewportParams=ViewportParams(x=125, y=212, zoom=0.8))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=False)
    for size in (50, 100, 200, 500):
        Save(build(size), args.output / f"telemetry-{size}.diagram.json")
    Save(build(50, lock_region=True), args.output / "telemetry-locked.diagram.json")
