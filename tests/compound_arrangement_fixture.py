"""An anchored sibling layout with a selected nested section and authored routes."""
from pathlib import Path
import json
from math import copysign
import os
import sys
from diagramengine import Arrange, Diagram, Edge, EdgeParams, Export, LayoutParams, Node, NodeParams, Save


def fixture(workspace_x=20, section_x=540, nested_x=20):
    def node(id, x, y, **params):
        return Node(id, str(id), NodeParams=NodeParams(x=x, y=y, **params))

    def edge(id, source, target, pins):
        return Edge(id, source, target, id, EdgeParams=EdgeParams(
            routing="orthogonal", waypoints=pins, label_offset_x=2.5),
            metadata={"signed": -0.0, "ulp": 1.0000000000000002})

    return Diagram([
        node("workspace", workspace_x, 16, width=1220, height=760, shape="group"),
        node("anchor", 52, 100, parent="workspace", width=160),
        node("section", section_x, 340, parent="workspace", width=350, height=255, shape="group"),
        node("nested", nested_x, 50, parent="section", width=305, height=170, shape="group"),
        node(7, 20, 54, parent="nested", width=95, height=50),
        node("7", 176, 54, parent="nested", width=95, height=50),
        node("companion", 920, 300, parent="workspace", width=155),
    ], [
        edge("internal", 7, "7", [[706.25, 486], [725.5, 486]]),
        edge("incoming", "anchor", "section", [[320.25, 150]]),
        edge("outside", "7", "companion", [[916.5, 440]]),
    ], id="compound-arrange", title="Arrange a nested section around a fixed input",
        LayoutParams=LayoutParams(algorithm="elk-layered", columns=2))


def measure(source, result):
    previous = source["nodes"][2]["NodeParams"]
    current = result["nodes"][2]["NodeParams"]
    container = source["nodes"][0]["NodeParams"]
    dx = (container["x"] + current["x"]) - (container["x"] + previous["x"])
    dy = (container["y"] + current["y"]) - (container["y"] + previous["y"])
    return dict(delta=[dx, dy], oldPins=source["edges"][0]["EdgeParams"]["waypoints"],
                newPins=result["edges"][0]["EdgeParams"]["waypoints"])


def check(source, result, measured):
    dx, dy = measured["delta"]
    assert dx or dy
    assert result["nodes"][:2] == source["nodes"][:2]
    assert result["nodes"][3:] == source["nodes"][3:]
    assert result["edges"][1:] == source["edges"][1:]
    original = source["edges"][0]
    edge = result["edges"][0]
    assert (type(edge["source"]), type(edge["target"])) == (int, str)
    assert copysign(1, edge["metadata"]["signed"]) == -1
    assert edge["metadata"]["ulp"].hex() == "0x1.0000000000001p+0"
    assert edge == {**original, "EdgeParams": {**original["EdgeParams"],
        "waypoints": [[x+dx if dx else x, y+dy if dy else y]
                      for x, y in measured["oldPins"]]}}


def main(root, prefix):
    source = fixture()
    Save(source, root / f"{prefix}-source.json")
    Export(source, root / f"{prefix}-source.html")
    rows = {}
    for algorithm in ("grid", "dagre", "elk-layered"):
        result = Arrange(source, ids=["anchor", "section"], fixed=["anchor"],
                         LayoutParams=LayoutParams(algorithm=algorithm, columns=2))
        Save(result, root / f"{prefix}-{algorithm}.json")
        rows[algorithm] = measure(source, result)
        if prefix != "parent":
            check(source, result, rows[algorithm])
    fractional = fixture(workspace_x=20.1, section_x=540.1, nested_x=20.2)
    result = Arrange(fractional, ids=["anchor", "section"], fixed=["anchor"])
    rows["fractional"] = measure(fractional, result)
    if prefix != "parent":
        check(fractional, result, rows["fractional"])
        Save(fractional, root / "candidate-fractional-source.json")
        Save(result, root / "candidate-fractional-expected.json")
    (root / f"{prefix}-metrics.json").write_text(json.dumps(rows, indent=2), encoding="utf-8")
    print(json.dumps(rows))


if __name__ == "__main__":
    main(Path(os.environ["DIAGRAMENGINE_EVIDENCE"]), sys.argv[1])
