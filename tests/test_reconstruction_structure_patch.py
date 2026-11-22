"""Native structural changes retain explicit identities and attachments."""

import json
from copy import deepcopy

import pytest

from diagramengine import Diagram, Edge, EdgeParams, Node, NodeParams, NodeStyleParams, Open, Port, Save
from diagramengine.reconstruction_structure_patch import apply_structure


def _node(identity, x, y, *, shape="rectangle", parent=None, label="", ports=(), metadata=None):
    return Node(identity, label, NodeParams=NodeParams(
        x=x, y=y, width=80, height=45, shape=shape, parent=parent,
    ), ports=ports, metadata=metadata)


def _at(document, identity):
    return next(node for node in document["nodes"] if node["id"] == identity)


def _world(document, identity):
    geometry = _at(document, identity)["NodeParams"]
    if geometry["parent"] is None:
        return geometry["x"], geometry["y"]
    x, y = _world(document, geometry["parent"])
    return x + geometry["x"], y + geometry["y"]


def test_recover_nested_groups_preserving_child_geometry_and_native_relationships(tmp_path):
    socket = Port("data", side="right", direction="output", offset=.75, value_type="records")
    receiver = Port("data", side="left", direction="input", offset=.25, value_type="records")
    original = Diagram(
        [_node(1, 60.5, 73.25, label="Source", ports=[socket], metadata={"scientific": -0.0}),
         _node("1", 142.75, 100.5, label="State", ports=[receiver]),
         _node("unrelated", -0.0, 400.5, label="Keeps its exact record")],
        [Edge("retained", 1, "1", "records", EdgeParams=EdgeParams(
            source_port="data", target_port="data", waypoints=[(131, 87), (136, 106)],
        ))],
        id="source", metadata={"sample": "10000000000000000000001"},
    )
    snapshot = json.dumps(original)
    # Supply inner before outer to exercise native parent order.
    plan = {
        "add_nodes": [
            _node("inner", 6.25, 11.25, shape="group", parent="outer", label="Subsystem"),
            _node("outer", 34.25, 52.5, shape="group", label="Process"),
        ],
        "reparent": [(1, "inner"), ("1", "outer")],
        "protected_nodes": [1, "1", "unrelated"],
        "protected_edges": ["retained"],
    }
    result = apply_structure(original, plan)
    assert [node["id"] for node in result["nodes"]] == ["outer", "inner", 1, "1", "unrelated"]
    assert _at(result, 1)["NodeParams"]["parent"] == "inner"
    assert _at(result, "1")["NodeParams"]["parent"] == "outer"
    assert _world(result, 1) == (60.5, 73.25)
    assert _world(result, "1") == (142.75, 100.5)
    assert result["edges"] == original["edges"]
    assert json.dumps(_at(result, "unrelated")) == json.dumps(_at(original, "unrelated"))
    assert json.dumps(_at(result, 1)["metadata"]) == '{"scientific": -0.0}'
    assert json.dumps(original) == snapshot
    path = tmp_path / "recovered.json"
    Save(result, path)
    assert Open(path) == result
    _at(result, 1)["metadata"]["scientific"] = 2
    assert json.dumps(original) == snapshot


def test_split_and_merge_preserve_the_corrected_edge_identity_and_explicit_attachments():
    original = Diagram(
        [_node("combined", 2, 15, label="Receiver archive",
               ports=[Port("archive", side="right", direction="output")]),
         _node("user", 150, 15, ports=[Port("input", side="left", direction="input")])],
        [Edge("sink", "combined", "user", "payload", EdgeParams=EdgeParams(
            source_port="archive", target_port="input",
        ), metadata={"evidence": "shaft-17"})],
    )
    original_edge = original["edges"][0]
    left = {**_at(original, "combined"), "label": "Receiver",
            "NodeParams": {**_at(original, "combined")["NodeParams"], "width": 42}}
    fragment = _node("framed-archive", 48, 15, label="Archive",
                     ports=[Port("return", side="right", direction="output")],
                     metadata={"sourceFragment": "contour-71"})
    refined = apply_structure(original, {
        "replace_nodes": [left],
        "add_nodes": [fragment],
        "reattach": [{"id": "sink", "source": "framed-archive", "source_port": "return"}],
        "protected_nodes": ["user"],
    })
    assert [item["id"] for item in refined["nodes"]] == ["combined", "user", "framed-archive"]
    assert refined["edges"][0]["source"] == "framed-archive"
    assert refined["edges"][0]["EdgeParams"]["source_port"] == "return"
    assert refined["edges"][0]["label"] == original_edge["label"]
    assert refined["edges"][0]["metadata"] == original_edge["metadata"]

    merged = apply_structure(refined, {
        "replace_nodes": [_at(original, "combined")],
        "remove_nodes": ["framed-archive"],
        "reattach": [{"id": "sink", "source": "combined", "source_port": "archive"}],
        "protected_nodes": ["user"],
    })
    assert merged == original


def test_coordinated_topology_changes_retain_edge_records_and_validate_the_combined_transaction():
    right = Port("result", side="right", direction="output", max_connections=1, value_type="records")
    inbound = Port("inbound", side="left", direction="input", max_connections=1, value_type="records")
    original = Diagram(
        [_node("one", 1, 30, ports=[right]), _node("two", 1, 90, ports=[right]),
         _node("three", 200, 30, ports=[inbound]), _node("four", 200, 90, ports=[inbound])],
        [Edge("r1", "one", "four", "declared payload one", EdgeParams=EdgeParams(
            source_port="result", target_port="inbound")),
         Edge("r2", "two", "three", "declared payload two", EdgeParams=EdgeParams(
            source_port="result", target_port="inbound"))],
    )
    one = {"id": "r1", "target": "three", "target_port": "inbound"}
    two = {"id": "r2", "target": "four", "target_port": "inbound"}
    with pytest.raises(ValueError, match="Port capacity exceeded"):
        apply_structure(original, {"reattach": [one]})
    corrected = apply_structure(original, {"reattach": [one, two]})
    assert corrected["edges"] == [
        {**original["edges"][0], "target": "three"}, {**original["edges"][1], "target": "four"},
    ]
    assert corrected["nodes"] == original["nodes"]


def test_fragments_and_spurious_objects_require_explicit_removal_without_cascade():
    original = Diagram(
        [_node("false-group", 20, 30, shape="group"), _node("child", 30, 40, parent="false-group"),
         _node("text-fragment", 180, 25, label="heading fragment")],
        [Edge("false-link", "text-fragment", "child")],
    )
    plan = {"remove_nodes": ["false-group", "text-fragment"],
            "reparent": [("child", None)], "protected_nodes": ["child"]}
    with pytest.raises(ValueError, match="explicit migration or removal"):
        apply_structure(original, plan)
    with pytest.raises(ValueError, match="explicitly retained or substituted group"):
        apply_structure(original, {"remove_nodes": ["false-group"]})
    kept = apply_structure(original, {**plan, "remove_edges": ["false-link"]})
    assert [node["id"] for node in kept["nodes"]] == ["child"]
    assert _world(kept, "child") == (50, 70)
    assert kept["edges"] == []
    assert len(original["nodes"]) == 3
    assert original["edges"][0]["id"] == "false-link"


def test_protects_exact_label_styling_named_ports_and_unsupported_numeric_rebasing():
    original = Diagram([
        _node("near", .1, 15, label="Read-only", ports=[Port("audit", side="right")]),
        _node("container", 128, 30, shape="group"),
        _node("target", 200, 25),
    ], [Edge("attached", "near", "target", EdgeParams=EdgeParams(source_port="audit"))])
    untouched = deepcopy(original)
    node = _at(original, "near")
    style = NodeStyleParams(fill="#051324")
    updated = Node("near", "Other label", NodeParams=NodeParams(x=.1, y=15),
                   NodeStyleParams=style, ports=[Port("audit", side="right")])
    with pytest.raises(ValueError, match="protected node"):
        apply_structure(original, {"replace_nodes": [updated], "protected_nodes": ["near"]})
    with pytest.raises(ValueError, match="retain existing named ports"):
        apply_structure(original, {"replace_nodes": [{**node, "ports": []}]})
    with pytest.raises(ValueError, match="displace a retained node"):
        apply_structure(original, {"reparent": [("near", "container")]})
    with pytest.raises(ValueError, match="explicit replacement port"):
        apply_structure(original, {"reattach": [{"id": "attached", "source": "container"}]})
    with pytest.raises(ValueError, match="protected relationship"):
        apply_structure(original, {"reattach": [{"id": "attached", "direction": "undirected"}],
                                   "protected_edges": ["attached"]})
    assert original == untouched


def test_reassignment_uses_native_type_and_refuses_implicit_descendant_movement():
    original = Diagram([
        _node("outer", 4, 15, shape="group"),
        _node("inner", 6.5, 25, shape="group", parent="outer"),
        _node("leaf", 2, 3, parent="inner", label="Owner"),
    ])
    leaf = _at(original, "leaf")
    corrected = apply_structure(original, {
        "replace_nodes": [{**leaf, "label": "Correct owner",
                           "NodeParams": {**leaf["NodeParams"], "shape": "ellipse"}}],
        "reparent": [["leaf", "outer"]],
        "protected_nodes": ["outer", "inner"],
    })
    assert _at(corrected, "leaf")["label"] == "Correct owner"
    assert _at(corrected, "leaf")["NodeParams"]["shape"] == "ellipse"
    assert _world(corrected, "leaf") == _world(original, "leaf")
    outer = _at(original, "outer")
    with pytest.raises(ValueError, match="displace a retained node"):
        apply_structure(original, {
            "replace_nodes": [{**outer, "NodeParams": {**outer["NodeParams"], "x": 5}}],
        })
    with pytest.raises(ValueError, match="container cycle"):
        apply_structure(original, {"reparent": [("outer", "inner")]})
