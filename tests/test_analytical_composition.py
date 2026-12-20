import copy

import pytest

from diagramengine import (
    ComponentParams, Composition, CompositionParams, Diagram, Discover, Export,
    Node, Open, Render, Save, SelectionBinding, UpdateComponent,
)


def board():
    diagram = Diagram([Node(1), Node("1"), Node("panel")], id="board",
                      metadata={"zero": -0.0, "ulp": 1.0000000000000002})
    return Composition(
        diagram,
        [ComponentParams("table", "panel", "table", "data/table.html", "</script>",
                         key_column="id", filter_on_selection=True)],
        [SelectionBinding("first", 1), SelectionBinding("second", "1")],
        CompositionParams(initial_selection="second"),
    )


def test_persisted_composition_preserves_types_and_owner(tmp_path):
    value = board()
    path = tmp_path / "composition.json"
    Save(value, path)
    assert Open(path) == value
    assert Open(path)["diagram"]["metadata"]["zero"].hex() == "-0x0.0p+0"
    assert Open(path)["bindings"] == [{"key": "first", "node": 1}, {"key": "second", "node": "1"}]
    assert value["components"][0]["owner"] == "TableEngine"
    assert "filter_on_selection" in Discover("ComponentParams")["ComponentParams"]
    html = str(Render(value, assets=False, mode="reader"))
    assert r"\u003c/script>" in html
    assert "data-diagramengine-assets" not in html
    with pytest.raises(ValueError, match="export HTML or JSON"):
        Export(value, tmp_path / "out.pptx")


@pytest.mark.parametrize("path", ["../table.html", "//example.net/table.html", "https://example.net/table.html",
                                  "table.html?q=1", "table.html#id", "table%2Ehtml", "table.html\n"])
def test_refuses_nonlocal_artifact_paths(path):
    with pytest.raises(ValueError, match="relative"):
        UpdateComponent(board(), "table", source=path)


def test_updates_do_not_change_binding_or_source_input():
    original = board()
    updated = UpdateComponent(original, "table", title="Revised", height=260)
    assert updated["components"][0]["title"] == "Revised"
    assert updated["bindings"] == original["bindings"]
    assert updated["diagram"] == original["diagram"]
    assert original["components"][0]["title"] == "</script>"
    invalid = copy.deepcopy(original)
    invalid["components"][0]["owner"] = "PlotEngine"
    with pytest.raises(ValueError, match="owner"):
        Open(invalid)
    with pytest.raises(ValueError, match="distinct"):
        Composition(original["diagram"], [original["components"][0]] * 2)

def test_aligned_ports_and_bindings(tmp_path):
    from diagramengine import Port
    sides = ["left", "right"]
    pair = Node(1, ports=Port(id=sides, side=sides, offset=0.3))
    assert pair == Node(1, ports=[Port("left", "left", 0.3), Port("right", "right", 0.3)])
    with pytest.raises(ValueError, match="one value per id"):
        Node(1, ports=Port(id=sides, side=["left"]))
    diagram = Diagram([pair, Node("1"), Node("panel")], id="board")
    components = [ComponentParams("table", "panel", "table", "data/table.html", "Details")]
    linked = Composition(diagram, components, SelectionBinding(key=["a", "b"], node=[1, "1"]))
    assert linked == Composition(diagram, components, [SelectionBinding("a", 1), SelectionBinding("b", "1")])
    path = tmp_path / "linked.json"
    Save(linked, path)
    assert Open(path) == linked
    with pytest.raises(ValueError, match="one node per key"):
        Composition(diagram, components, SelectionBinding(key=["a", "b"], node=[1]))
