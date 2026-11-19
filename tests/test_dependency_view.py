import math

import pytest

import diagramengine as de


def test_view_keeps_context_and_typed_original_records(tmp_path):
    source = de.Diagram(
        [de.Node("frame", "Repository", de.NodeParams(shape="group", x=10, y=44, width=520, height=360)),
         de.Node("modules", "Modules", de.NodeParams(shape="group", parent="frame", x=16, y=50, width=440, height=220)),
         de.Node(1, "Read", de.NodeParams(parent="modules", x=18, y=48),
                 metadata={"zero": -0.0, "ulp": math.nextafter(1.0, 2.0)}),
         de.Node("1", "Validate", de.NodeParams(parent="modules", x=206, y=48)),
         de.Node("consume", "Consume", de.NodeParams(x=520, y=100)),
         de.Node("observation", "Outside scope", de.NodeParams(x=960, y=60))],
        [de.Edge(1, 1, "1"), de.Edge("1", "1", "consume"),
         de.Edge("excluded", 1, "1"), de.Edge("outside", "observation", "consume")],
        id="scope-source", metadata={"current": "source digest"},
    )
    original = de.Open(source)
    choices = [1, "1", "outside"]
    upstream = de.DependencyView(source, choices, ["1"], id="upstream")
    assert upstream["scope"] == {
        "source_id": "scope-source", "direction": "prerequisites", "prerequisite_end": "source",
        "targets": ["1"], "nodes": [1, "1"], "containing_groups": ["frame", "modules"], "edges": [1]
    }
    assert upstream["document"]["nodes"] == source["nodes"][:4]
    assert upstream["document"]["edges"] == source["edges"][:1]
    assert upstream["document"]["metadata"] == source["metadata"]
    downstream = de.DependencyView(source, choices, ["1"], id="changed", direction="dependents")
    assert downstream["scope"]["nodes"] == ["1", "consume"]
    assert downstream["scope"]["edges"] == ["1"]
    both = de.DependencyView(source, choices, ["1"], id="context", direction="both")
    assert both["scope"]["nodes"] == [1, "1", "consume"]
    assert both["scope"]["edges"] == [1, "1"]
    reverse = de.DependencyView(source, choices, ["1"], id="reverse", prerequisite_end="target")
    assert reverse["scope"]["edges"] == ["1"]
    assert reverse["document"]["edges"][0] == source["edges"][1]
    path = tmp_path / "focus.json"
    de.Save(upstream["document"], path)
    reopened = de.Open(path)
    assert reopened == upstream["document"]
    assert math.copysign(1, reopened["nodes"][2]["metadata"]["zero"]) == -1
    assert reopened["nodes"][2]["metadata"]["ulp"] == math.nextafter(1.0, 2.0)
    with pytest.raises(ValueError, match="distinct view identity"):
        de.DependencyView(source, choices, ["1"], id="scope-source")
    with pytest.raises(ValueError, match="explicit dependency view targets"):
        de.DependencyView(source, choices, [], id="empty")
    assert source == original


def test_refuses_unknown_or_undirected_links_and_accepts_isolated_targets():
    source = de.Diagram([de.Node(1, "Source"), de.Node(2, "Target")],
                        [de.Edge("note", 1, 2, EdgeParams=de.EdgeParams(direction="undirected"))])
    with pytest.raises(ValueError, match="must be directed"):
        de.DependencyView(source, ["note"], [1], id="bad")
    with pytest.raises(ValueError, match="Unknown target node identity"):
        de.DependencyView(source, [], ["1"], id="bad")
    result = de.DependencyView(source, [], [1], id="single")
    assert result["scope"]["nodes"] == [1] and result["document"]["edges"] == []
