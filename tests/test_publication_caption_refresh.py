"""Keep exact reviewed placements across a compatible source caption change."""
from copy import deepcopy

import diagramengine as de


def dependency_book():
    source = de.Diagram(
        [de.Node("app", "CLI application"), de.Node(1, "Document generator"), de.Node("1", "Flag parser")],
        [de.Edge(1, "app", 1, label="v2.0.3"), de.Edge("1", "app", "1", label="v1.0.5")],
        id="cli-requirements",
    )
    book = de.ComposePublication(source)
    reviewed = book["pages"][0]
    draft = next(node for node in reviewed["nodes"] if type(node["id"]) is int)
    draft["NodeParams"]["y"] += 8
    draft["NodeStyleParams"]["fill"] = "#236274"
    edge = next(edge for edge in reviewed["edges"] if type(edge["id"]) is int)
    edge["EdgeParams"]["label_offset_y"] -= 5
    return source, de.Open(book)


def test_compatible_caption_refresh_preserves_all_reviewed_layout_and_source():
    source, book = dependency_book()
    reviewed = book["pages"][0]
    previous = reviewed["id"]
    snapshot = deepcopy(book)
    incoming = de.Update(source, 1, kind="edge", label="v2.0.4")
    refreshed = de.RefreshPublication(book, incoming)
    assert refreshed["status"] == "ready"
    assert book == snapshot
    total = refreshed["publication"]
    assert total["pages"][-1] == incoming
    overview = total["pages"][0]
    assert overview["metadata"]["publicationIndex"]["retainedLayouts"] == [previous]
    assert previous in refreshed["changedPages"]
    assert overview["nodes"] == reviewed["nodes"]
    assert [edge["EdgeParams"] for edge in overview["edges"]] == [
        edge["EdgeParams"] for edge in reviewed["edges"]
    ]
    values = [(type(edge["id"]), edge["label"]) for edge in overview["edges"]]
    assert values == [(int, "v2.0.4"), (str, "v1.0.5")]


def test_caption_growth_reflows_a_placement_that_causes_new_overlap():
    source, book = dependency_book()
    previous = book["pages"][0]["id"]
    expanded = "Stable release with corrected documentation requirements " * 5
    incoming = de.Update(source, 1, kind="edge", label=expanded)
    updated = de.RefreshPublication(book, incoming)
    assert updated["status"] == "ready"
    overview = updated["publication"]["pages"][0]
    assert overview["metadata"]["publicationIndex"]["rebuiltLayouts"] == [previous]
    assert "retainedLayouts" not in overview["metadata"]["publicationIndex"]
    assert updated["publication"]["pages"][-1] == incoming
    edited = next(node for node in overview["nodes"] if type(node["id"]) is int)
    assert edited["NodeStyleParams"]["fill"] == "#236274"
