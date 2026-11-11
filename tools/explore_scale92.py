"""Measure serialized exploratory graphs and the installed native Open boundary."""
from hashlib import sha256
import json
from pathlib import Path
import sys
import time

from diagramengine import Open


def write_graph(template, target, size):
    encoder = json.JSONEncoder(ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    nodes = template["nodes"]
    envelope = {k: v for k, v in template.items() if k not in ("nodes", "edges")}
    envelope["id"] = f"explore-{size}"
    envelope["title"] = f"Exploratory {size}-node dependency chain"
    edge = template["edges"][0]
    with target.open("w", encoding="utf8") as f:
        f.write(encoder.encode(envelope)[:-1] + ',"nodes":[')
        for i in range(size):
            if i:
                f.write(",")
            f.write(encoder.encode({**nodes[i % len(nodes)], "id": f"n{i}", "label": f"Supplied {i}"}))
        f.write('],"edges":[')
        for i in range(size - 1):
            if i:
                f.write(",")
            f.write(encoder.encode({**edge, "id": f"e{i}", "source": f"n{i}", "target": f"n{i+1}"}))
        f.write("]}\n")


def main():
    source, output = map(Path, sys.argv[1:])
    template = Open(source)
    output.mkdir(parents=True, exist_ok=True)
    rows = []
    for size in (25_000, 50_000):
        target = output / f"{size}.json"
        started = time.perf_counter()
        write_graph(template, target, size)
        write_seconds = time.perf_counter() - started
        started = time.perf_counter()
        try:
            Open(target)
        except ValueError as error:
            message = str(error)
            if "10000 nodes" not in message:
                raise
        else:
            raise AssertionError("Exploratory input unexpectedly accepted")
        open_seconds = time.perf_counter() - started
        with target.open("rb") as f:
            digest = sha256()
            for chunk in iter(lambda: f.read(1024 * 1024), b""):
                digest.update(chunk)
        rows.append({
            "nodes": size, "edges": size - 1, "bytes": target.stat().st_size,
            "sha256": digest.hexdigest(), "fixtureWriteSeconds": write_seconds,
            "installedOpenRefusalSeconds": open_seconds, "refusal": message,
        })
    (output / "EXPLORATORY.json").write_text(json.dumps(rows, indent=2) + "\n", encoding="utf8")
    print(json.dumps(rows))


if __name__ == "__main__":
    main()
