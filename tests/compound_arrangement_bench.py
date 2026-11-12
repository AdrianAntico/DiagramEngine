"""Generate the same regional arrangement workload from two installed sources."""
from pathlib import Path
import sys
from diagramengine import Diagram, Edge, Export, Node, NodeParams
from compound_arrangement_fixture import fixture


def matched_case(objects):
    source = fixture()
    nodes, edges = list(source["nodes"]), list(source["edges"])
    def node(id, x, y):
        return Node(id, id, NodeParams=NodeParams(x=x, y=y))
    # Peer panels outside the selected workspace remain independent.
    pairs, singles = divmod(objects - len(nodes) - len(edges), 3)
    for i in range(pairs):
        x, y = 1600+(i % 12)*460, (i // 12)*180
        start, end = f"input-{i}", f"result-{i}"
        nodes.extend((node(start, x, y), node(end, x+200, y)))
        edges.append(Edge(f"transfer-{i}", start, end))
    nodes.extend(node(f"extra-{i}", 1600+200*i, -190) for i in range(singles))
    # Retain the fixture's authored settings and all supplied metadata.
    return {**source, "nodes": nodes, "edges": edges}


def crossing_case():
    positions = [("source-a", 110, 120), ("source-b", 110, 330),
                 ("target-a", 540, 120), ("target-b", 540, 330)]
    nodes = [Node("workspace", "Review workspace",
                  NodeParams=NodeParams(x=20, y=16, width=1080, height=650, shape="group"))]
    nodes.extend(Node(id, id, NodeParams=NodeParams(x=x, y=y, parent="workspace"))
                 for id, x, y in positions)
    from diagramengine import EdgeParams, LayoutParams
    straight = EdgeParams(routing="straight")
    edges = [Edge("first", "source-a", "target-b", EdgeParams=straight),
             Edge("second", "source-b", "target-a", EdgeParams=straight)]
    return Diagram(nodes, edges, id="crossings", title="Arrange an intersecting review flow",
                   LayoutParams=LayoutParams(algorithm="elk-layered"))


def main(root, prefix):
    for size in (25, 60, 100, 250, 500, 1000):
        Export(matched_case(size), root / f"{prefix}-{size}.html")
    if prefix == "candidate":
        Export(crossing_case(), root / "crossing.html")


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2])
