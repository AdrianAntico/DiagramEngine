import pytest

from diagramengine import Code, Diagram, Edge, IsometricBlock, Node, Open, Save, Update


def test_grouped_multilevel_equipment_keeps_semantic_attachments(tmp_path):
    parts = IsometricBlock("rack", 140, 80, width=90, depth=45, height=80,
                           detail="equipment", tiers=4, bevel=3, grouped=True)
    doc = Diagram([*parts["nodes"], Node("sink")], [Edge("wire", "rack", "sink")])
    group, *children = parts["nodes"]
    assert group["id"] == "rack.assembly"
    assert all(n["NodeParams"]["parent"] == group["id"] for n in children)
    assert len([n for n in children if ".seam." in n["id"]]) == 8
    assert all(0 <= n["NodeParams"]["x"] < group["NodeParams"]["width"] for n in children)
    cap = next(n for n in children if n["id"] == "rack")
    assert cap["NodeParams"]["x"] == cap["NodeParams"]["y"] == 0
    assert cap["NodeStyleParams"]["fill_end"] is not None

    after = Update(doc, target="rack", label="Service rack")
    assert after["edges"] == doc["edges"]
    assert next(n for n in after["nodes"] if n["id"] == "rack")["NodeParams"] == cap["NodeParams"]
    file = tmp_path / "rack.json"
    Save(after, file)
    assert Open(file) == after
    namespace = {}
    exec(Code(after), namespace)
    assert namespace["diagram"] == after


@pytest.mark.parametrize("settings", [{"tiers": 0}, {"bevel": 41}, {"grouped": "yes"}])
def test_invalid_assembly_options_refuse(settings):
    with pytest.raises(ValueError):
        IsometricBlock("rack", 140, 80, **settings)
