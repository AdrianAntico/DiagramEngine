"""Radial arrangement through the installed host and packaged kernel."""
import math

import pytest

from diagramengine import Arrange, Diagram, Edge, EdgeParams, LayoutParams, Node, NodeParams, Open, Save


def tree():
    nodes = [
        Node(identity, str(identity), NodeParams=NodeParams(x=250 + 130*i, y=270, width=100, height=48),
             metadata={"measurement": [-0.0, 1.0000000000000002]})
        for i, identity in enumerate(["root", 1, "1", "leaf-a", "leaf-b"])
    ]
    pairs = [("root", 1), ("root", "1"), (1, "leaf-a"), ("1", "leaf-b")]
    return Diagram(nodes, [Edge(f"link-{i}", a, b) for i, (a, b) in enumerate(pairs)],
                   id="radial-test", LayoutParams=LayoutParams(algorithm="elk-radial"))


def test_radial_geometry_and_persistence(tmp_path):
    before = tree()
    after = Arrange(before, fixed=["root"])
    assert after["edges"] == before["edges"]
    assert after["nodes"][0] == before["nodes"][0]
    assert after == Arrange(before, fixed=["root"])
    centers = []
    for original, arranged in zip(before["nodes"], after["nodes"], strict=True):
        assert type(original["id"]) is type(arranged["id"])
        assert original["id"] == arranged["id"]
        assert math.copysign(1, arranged["metadata"]["measurement"][0]) == -1
        assert arranged["metadata"]["measurement"][1] == 1.0000000000000002
        p = arranged["NodeParams"]
        centers.append((p["x"] + p["width"]/2, p["y"] + p["height"]/2))
    radii = [math.dist(centers[0], point) for point in centers[1:]]
    assert radii[0] == pytest.approx(radii[1])
    assert radii[2] == pytest.approx(radii[3])
    assert radii[2] > radii[0] > 0
    path = tmp_path / "arranged.json"
    Save(after, path)
    assert Open(path) == after
    assert math.copysign(1, Open(path)["nodes"][0]["metadata"]["measurement"][0]) == -1


def test_radial_refuses_unsupported_edits_without_changing_source():
    original = tree()
    with pytest.raises(ValueError, match="only its root"):
        Arrange(original, fixed=[1])
    with pytest.raises(ValueError, match="exactly one root"):
        Arrange(original, ids=["leaf-a", "leaf-b"])
    for edge, expected in [
        (Edge("extra", "root", "leaf-a"), "one directed parent"),
        (Edge("extra", "leaf-a", "root"), "exactly one root"),
        (Edge("extra", "root", "leaf-a", EdgeParams=EdgeParams(waypoints=[(100, 200)])), "authored route"),
    ]:
        invalid = Diagram(original["nodes"], [*original["edges"], edge],
                          LayoutParams=LayoutParams(algorithm="elk-radial"))
        with pytest.raises(ValueError, match=expected):
            Arrange(invalid)
    assert original == tree()
