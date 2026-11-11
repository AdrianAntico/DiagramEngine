"""Prepare the matched browser workload using the installed public API."""
from hashlib import sha256
import json
from pathlib import Path
import sys

import diagramengine as de


def prepare_small(size, density):
    nodes = [
        de.Node(
            f"n{i}", f"Supplied {i}",
            NodeParams=de.NodeParams(x=(i % 30) * 220, y=(i // 30) * 120),
            metadata={"zero": -0.0, "ulp": 1.0000000000000002},
        )
        for i in range(size)
    ]
    edges = [
        de.Edge(
            f"{prefix}{i}", f"n{i}", f"n{(i + offset) % size}",
            EdgeParams=de.EdgeParams(routing="orthogonal" if density == 2 else "curve"),
        )
        for prefix, offset in ([("e", 1)] if density == 1 else [("e", 1), ("cross", 17)])
        for i in range(size - 1)
    ]
    return de.Diagram(
        nodes, edges, id=f"scale-{size}-{density}",
        EditorParams=de.EditorParams(height=800, inspector=False, guides=False),
        ViewportParams=de.ViewportParams(x=30, y=30, zoom=.8),
    )


def main():
    scale, output = map(Path, sys.argv[1:])
    output.mkdir(parents=True, exist_ok=True)
    manifest = {}
    for size in (100, 1000, 5000):
        for density in (1, 2):
            file = f"{size}-{density}.json"
            document = prepare_small(size, density) if size == 100 else de.Open(scale / file)
            target = output / file
            de.Save(document, target)
            manifest[file] = sha256(target.read_bytes()).hexdigest()
    (output / "INPUTS.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf8")


if __name__ == "__main__":
    main()
