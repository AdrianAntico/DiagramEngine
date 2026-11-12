from pathlib import Path
import sys
from diagramengine import Arrange, Diagram, Edge, EdgeParams, Export, LayoutParams, Node, NodeParams, Open, Save

def make(width):
    def n(id, x, y, **params):
        return Node(id, id, NodeParams=NodeParams(x=x, y=y, **params))
    nodes = [n("region", 24, 24, shape="group", width=width, height=470),
             n("a", 35, 80, parent="region"), n("b", 35, 220, parent="region"),
             n("c", width-210, 80, parent="region"),
             n("block", min(600, width-210), 80, parent="region")]
    edges = [Edge("ab", "a", "b", "Explicit relationship", EdgeParams=EdgeParams(label_offset_x=12.5)),
             Edge("bc", "b", "c", metadata={"ulp": 1.0000000000000002, "zero": -0.0})]
    return Diagram(nodes, edges, id="regional", title="Arrange selected siblings", LayoutParams=LayoutParams(algorithm="elk-layered"))

def main(out):
    source = make(1200)
    revised = Arrange(source, ids=["a", "b", "c"])
    assert source["nodes"][0] == revised["nodes"][0] and source["nodes"][4] == revised["nodes"][4]
    assert source["edges"] == revised["edges"]
    container = source["nodes"][0]["NodeParams"]
    blocker = source["nodes"][4]["NodeParams"]
    for node in revised["nodes"][1:4]:
        g = node["NodeParams"]
        assert g["x"] >= 28 and g["x"]+g["width"] <= container["width"]-28
        assert g["y"] >= 68 and g["y"]+g["height"] <= container["height"]-28
        assert (g["y"] >= blocker["y"]+blocker["height"] or
                g["x"] >= blocker["x"]+blocker["width"] or
                g["y"]+g["height"] <= blocker["y"] or
                g["x"]+g["width"] <= blocker["x"])
    narrow = make(690)
    try:
        Arrange(narrow, ids=["a", "b", "c"])
    except ValueError as error:
        assert "without moving fixed or unselected shapes" in str(error)
    else:
        raise AssertionError("Expected impossible regional layout to refuse")
    for name, doc in [("regional-before", source), ("regional-after", revised)]:
        path = out / (name + ".json")
        Save(doc, path)
        assert Open(path) == doc
        Export(doc, out / (name + ".html"))
    print("Regional layout preserves authored caption offsets, excluded siblings and bounds")

if __name__ == "__main__":
    main(Path(sys.argv[1]))
