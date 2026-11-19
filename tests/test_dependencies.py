"""Declared dependency analysis through the installed public API."""

import pytest

from diagramengine import AnalyzeDependencies, Diagram, DiagramDocument, Discover, Edge, EdgeParams, Node, Open, Save


def graph():
    return Diagram(
        [Node(identity, str(identity), metadata={"zero": -0.0}) for identity in
         [1, "1", "prepare", "package", "report", "annotation", "x", "y", "z"]],
        [
            Edge(1, 1, "prepare"),
            Edge("1", "1", "prepare"),
            Edge("also", 1, "prepare"),
            Edge("assemble", "prepare", "package"),
            Edge("audit", "package", "report"),
            Edge("guide", "annotation", "package", EdgeParams=EdgeParams(direction="bidirectional")),
        ],
    )


def test_dependencies_keep_typed_identifiers_and_witnesses(tmp_path):
    doc = graph()
    path = tmp_path / "exact.diagram.json"
    Save(doc, path)
    before = path.read_bytes()
    selected = ["audit", "assemble", "also", "1", 1]
    result = AnalyzeDependencies(Open(path), selected, ["package"])
    assert result == {
        "scope": "declared-dependencies",
        "prerequisite_end": "source",
        "declared_edges": [1, "1", "also", "assemble", "audit"],
        "targets": ["package"],
        "required": [1, "1", "prepare", "package"],
        "prerequisite_paths": [
            {"node": 1, "via": "prepare", "edge": 1},
            {"node": "1", "via": "prepare", "edge": "1"},
            {"node": "prepare", "via": "package", "edge": "assemble"},
        ],
        "impact_paths": [{"node": "report", "via": "package", "edge": "audit"}],
        "cycles": [],
        "plan": [1, "1", "prepare", "package"],
    }
    assert AnalyzeDependencies(doc, list(reversed(selected)), ["package"]) == result
    assert AnalyzeDependencies(doc, selected, [1], prerequisite_end="target")["plan"] == [
        "report", "package", "prepare", 1,
    ]
    assert AnalyzeDependencies(doc, [], ["annotation"])["plan"] == ["annotation"]
    Save(doc, path)
    assert b'"zero":-0.0' in before and path.read_bytes() == before
    assert "prerequisite_end='source'" in Discover("AnalyzeDependencies")["AnalyzeDependencies"]


def test_cycles_block_only_the_target_closure_and_return_closed_edge_witnesses():
    source = graph()
    extra = [
        Edge("retry", "report", "prepare"),
        Edge("xy", "x", "y"),
        Edge("yx", "y", "x"),
        Edge("self", "z", "z"),
    ]
    doc = Diagram(source["nodes"], source["edges"] + extra)
    selected = [edge["id"] for edge in doc["edges"] if edge["id"] != "guide"]
    blocked = AnalyzeDependencies(doc, selected, ["package"])
    expected = {
        "members": ["prepare", "package", "report"],
        "witness": {"nodes": ["prepare", "package", "report", "prepare"], "edges": ["assemble", "audit", "retry"]},
    }
    assert blocked["plan"] is None and blocked["cycles"] == [expected]
    assert AnalyzeDependencies(doc, selected, [1])["plan"] == [1]
    assert AnalyzeDependencies(doc, selected)["cycles"] == [
        expected,
        {"members": ["x", "y"], "witness": {"nodes": ["x", "y", "x"], "edges": ["xy", "yx"]}},
        {"members": ["z"], "witness": {"nodes": ["z", "z"], "edges": ["self"]}},
    ]


@pytest.mark.parametrize(("edges", "targets", "direction", "diagnostic"), [
    (["guide"], ["package"], "source", "must be directed"),
    ([1, 1], ["package"], "source", "Duplicate dependency edge"),
    (["unknown"], ["package"], "source", "Unknown dependency edge"),
    ([True], ["package"], "source", "Invalid dependency edge"),
    ([1], [False], "source", "Invalid target node"),
    ([1], ["missing"], "source", "Unknown target node"),
    ([1], ["prepare", "prepare"], "source", "Duplicate target node"),
    ([1], [], "source", "at least one target"),
    ([1], None, "inferred", "prerequisite_end"),
    ([], None, "source", "at least one target"),
    ("prepare", None, "source", "must be a list or tuple"),
])
def test_scope_and_selector_refusals(edges, targets, direction, diagnostic):
    with pytest.raises(ValueError, match=diagnostic):
        AnalyzeDependencies(graph(), edges, targets, prerequisite_end=direction)


def test_multipage_requires_a_chosen_native_page():
    with pytest.raises(ValueError, match="Select one native diagram"):
        AnalyzeDependencies(DiagramDocument([graph()]), [1])


def test_critical_edge_review_completes_broad_fanout_with_parallel_and_self_links():
    size = 420
    original_nodes = [Node("hub", "Supplied coordinator")]
    original_edges, critical = [], []
    for i in range(size):
        relay, target = f"relay-{i}", f"target-{i}"
        original_nodes.extend([Node(relay), Node(target)])
        original_edges.extend([
            Edge(f"dispatch-{i}", "hub", relay),
            Edge(f"finish-{i}", relay, target),
            Edge(f"bypass-{i}", "hub", target),
        ])
        critical.append(f"dispatch-{i}")
        if i != 0:
            critical.append(f"finish-{i}")
    original_edges.extend([Edge(1, "relay-0", "target-0"), Edge("1", "relay-0", "relay-0")])
    document = Diagram(original_nodes, original_edges)
    link_ids = [edge["id"] for edge in original_edges]
    structure = AnalyzeDependencies(document, link_ids, structure=True)["structure"]
    assert structure["critical_edges"] == critical
    assert structure["critical_review"] == {"checked": len(link_ids), "selected": len(link_ids), "complete": True}
    reverse = AnalyzeDependencies(document, link_ids, prerequisite_end="target", structure=True)
    assert reverse["structure"]["critical_edges"] == critical
