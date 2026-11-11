"""Create deterministic 10,000-node fixtures through the installed public API."""
from hashlib import sha256
import json
from pathlib import Path
import sys

from diagramengine import Diagram, Edge, EdgeParams, EditorParams, Export, Node, NodeParams, Save, ViewportParams

SIZE = 10_000


def prepared(case):
    groups = []
    if case == "nested":
        for i in range(96):
            group = f"outer{i}"
            groups.append(Node(group, f"Container {i}", NodeParams=NodeParams(
                shape="group", x=(i % 10) * 2500, y=(i // 10) * 1600, width=2240, height=1440
            )))
            for j in range(4):
                groups.append(Node(f"inner{i * 4 + j}", f"Subsystem {i}.{j}", NodeParams=NodeParams(
                    parent=group, shape="group", x=35 + (j % 2) * 1080, y=45 + (j // 2) * 675,
                    width=1040, height=640
                )))
    count = SIZE - len(groups)
    nodes = list(groups)
    for i in range(count):
        parent = f"inner{i // 25}" if groups else None
        x = 24 + (i % 5) * 198 if groups else (i % 30) * 220
        y = 55 + ((i % 25) // 5) * 112 if groups else (i // 30) * 120
        nodes.append(Node(
            f"n{i}", f"Supplied {i}", NodeParams=NodeParams(parent=parent, x=x, y=y),
            metadata={"ordinal": i, "zero": -0.0, "ulp": 1.0000000000000002},
        ))
    routing = "orthogonal" if case in ("dense", "nested") else "curve"
    style = EdgeParams(routing=routing)
    edges = [
        Edge(f"e{i}", "n0" if case == "hub" else f"n{i}", f"n{i + 1}", EdgeParams=style)
        for i in range(count - 1)
    ]
    if case in ("dense", "nested"):
        edges.extend(Edge(f"cross{i}", f"n{i}", f"n{(i + 17) % count}", EdgeParams=style)
                     for i in range(count - 1))
    return Diagram(
        nodes, edges, id=f"scale91-{case}", title=f"Prepared {case} diagram",
        EditorParams=EditorParams(height=800, inspector=False, guides=False),
        ViewportParams=ViewportParams(x=30, y=30, zoom=.8),
        metadata={"scope": "Illustrative declared relationships", "zero": -0.0},
    )


def main():
    output = Path(sys.argv[1])
    output.mkdir(parents=True, exist_ok=True)
    manifest = {}
    for case in ("sparse", "dense", "nested", "hub"):
        document = prepared(case)
        native = output / (case + ".json")
        Save(document, native)
        Export(document, output / (case + ".html"))
        manifest[case] = {
            "nodes": len(document["nodes"]), "edges": len(document["edges"]),
            "groups": sum(n["NodeParams"]["shape"] == "group" for n in document["nodes"]),
            "nativeSHA256": sha256(native.read_bytes()).hexdigest(),
        }
    (output / "INPUTS.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf8")


if __name__ == "__main__":
    main()
