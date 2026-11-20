"""Keep semantic membership and canonical relationship homes exact."""
from copy import deepcopy
import json
import math

import pytest

import diagramengine as de


def prepared():
    nodes = [
        de.Node("intake", "Intake", de.NodeParams(shape="group", x=80, y=20, width=500, height=300)),
        de.Node("delivery", "Delivery", de.NodeParams(shape="group", x=800, y=20, width=500, height=300)),
        de.Node("review", "Review", de.NodeParams(shape="group", parent="delivery", x=0, y=40,
                                                    width=380, height=220)),
        de.Node(1, "Receive", de.NodeParams(parent="intake", x=50, y=45), ports=[
            de.Port("out", side="right", direction="output")], metadata={"signed": -0.0}),
        de.Node("1", "Confirm", de.NodeParams(parent="intake", x=260, y=45), ports=[
            de.Port("in", side="left", direction="input")]),
        de.Node("publish", "Publish", de.NodeParams(parent="review", x=45, y=45)),
        de.Node("accept", "Accept", de.NodeParams(parent="review", x=220, y=45)),
    ]
    edges = [
        de.Edge(1, 1, "1", EdgeParams=de.EdgeParams(source_port="out", target_port="in")),
        de.Edge("1", "1", "publish", label="Verified handoff", metadata={"value": 1.0000000000000002}),
        de.Edge("done", "publish", "accept"),
    ]
    return de.Diagram(nodes, edges, id="engineering-services", title="Engineering services")


def leaves(part):
    if not part["children"]:
        return [part]
    return [leaf for child in part["children"] for leaf in leaves(child)]


def test_recursive_book_preserves_one_relationship_home_and_refreshes_independently(tmp_path):
    source = prepared()
    options = de.SourceDecompositionParams("authored", 2, 5)
    plan = de.DecomposeSource(source, options)
    assert plan["status"] == "decomposed"
    assert any(child["children"] for child in plan["root"]["children"])
    book = de.ComposeSourcePublication(source, plan)
    assert not de.CompareRevisions(source, book["pages"][-1])
    assert math.copysign(1, book["pages"][-1]["nodes"][3]["metadata"]["signed"]) < 0
    views = {page["id"]: page for page in book["pages"][:-1]}
    index = book["pages"][0]["metadata"]["publicationIndex"]
    assert index["sourceHierarchy"]["options"]["strategy"] == "authored"
    assert len(index["nodes"]) == len(source["nodes"])
    assert set(row["id"] for row in index["nodes"]) == {node["id"] for node in source["nodes"]}
    for row, edge in zip(index["edges"], source["edges"], strict=True):
        assert type(row["id"]) is type(edge["id"])
        canonical_appearances = [(page["id"], actual) for page in views.values()
                                 for actual in page["edges"] if actual["id"] == edge["id"]]
        (page, actual), = canonical_appearances
        assert page == row["page"]
        assert (actual["id"], actual["source"], actual["target"], actual["metadata"]) == (
            edge["id"], edge["source"], edge["target"], edge["metadata"])
    path = tmp_path / "recursive.diagram.json"
    de.Save(book, path)
    assert de.Open(path) == book
    incoming = de.Update(source, "accept", label="Accept reviewed release")
    refreshed = de.RefreshPublication(path, incoming)
    assert refreshed["status"] == "ready"
    updated = refreshed["publication"]
    assert updated["pages"][-1] == incoming
    next_index = updated["pages"][0]["metadata"]["publicationIndex"]
    assert next_index["sourceHierarchy"]["options"]["strategy"] == "authored"
    assert next_index["reusedPages"]


def test_tampered_membership_and_edits_are_refused(tmp_path):
    source = prepared()
    plan = de.DecomposeSource(source, de.SourceDecompositionParams("authored", 2))
    bad_plan = deepcopy(plan)
    leaves(bad_plan["root"])[0]["nodeIds"].append("foreign")
    with pytest.raises(ValueError, match="Unknown source entity|membership"):
        de.ComposeSourcePublication(source, bad_plan)
    bad_plan = deepcopy(plan)
    bad_plan["root"]["relationships"]["internal"].pop()
    with pytest.raises(ValueError, match="relationship receipt"):
        de.SourceWorkspace(source, bad_plan)
    selected = next(part for part in leaves(plan["root"]) if "publish" in part["nodeIds"])
    workspace = de.SourceWorkspace(source, plan, selected["id"])
    assert next(record for record in workspace["boundary"] if record["edge"]["id"] == "1")["external"]["id"] == "1"
    changed = {**workspace, "document": de.Update(workspace["document"], "publish", label="Different meaning")}
    with pytest.raises(ValueError, match="preserving original records"):
        de.ComposeSourcePublication(source, plan, workspaces=[changed])
    with pytest.raises(ValueError, match="stale"):
        de.ComposeSourcePublication(source, plan, workspaces=[{**workspace, "fingerprint": "invalid"}])


def test_review_receipt_round_trip_retains_fitted_geometry_and_exact_values():
    source = de.Diagram([
        de.Node("a", "A", de.NodeParams(x=80, y=100, width=220, height=160),
                metadata={"reference": {"z": -0.0, "a": 1.0000000000000002}}),
        de.Node("b", "B", de.NodeParams(x=480, y=100, width=220, height=160)),
        de.Node("outside", "C", metadata={"source_path": "external/component.py"}),
    ], [de.Edge("ab", "a", "b", EdgeParams=de.EdgeParams(routing="orthogonal")),
        de.Edge("bc", "b", "outside", metadata={"z": -0.0, "a": 1.0000000000000002})],
        id="preview")
    plan = de.DecomposeSource(source, de.SourceDecompositionParams("source"))
    component = next(part for part in leaves(plan["root"]) if "a" in part["nodeIds"])
    scope = de.SourceWorkspace(source, plan, component["id"])
    assert scope["boundary"][0]["edge"]["id"] == "bc"
    # Serializers can reorder object fields. Order of records and exact
    # numeric/typed values still participate in the receipt.
    edited = json.loads(json.dumps(scope, sort_keys=True))
    local = edited["document"]
    geometry = de.NodeParams(**{**local["nodes"][0]["NodeParams"], "x": 90})
    revised = de.Update(local, "a", NodeParams=geometry)
    book = de.ComposeSourcePublication(source, plan, workspaces=[{**edited, "document": revised}])
    (receipt,) = book["pages"][0]["metadata"]["publicationIndex"]["workspaceReview"]
    detail = next(page for page in book["pages"] if page["id"] == receipt["page"])
    assert receipt["placement"] == "retained"
    assert next(node for node in detail["nodes"] if node["id"] == "a")["NodeParams"]["x"] == 90
    assert math.copysign(1, detail["nodes"][0]["metadata"]["reference"]["z"]) < 0
    edited["boundary"][0]["edge"]["metadata"]["z"] = 0.0
    with pytest.raises(ValueError, match="boundary receipt"):
        de.ComposeSourcePublication(source, plan, workspaces=[edited])


@pytest.mark.parametrize(("visible", "locked"), [(True, True), (False, False)])
def test_workspace_cannot_drop_a_lock_or_visibility_inherited_from_an_external_parent(visible, locked):
    layers = [{"id": "base", "name": "Base", "visible": True, "locked": False},
              {"id": "restricted", "name": "Restricted", "visible": visible, "locked": locked}]
    source = de.Diagram([
        de.Node("parent", "Owner", de.NodeParams(shape="group"),
                metadata={"diagramStudioLayer": "restricted", "source_path": "owners/group.py"}),
        de.Node("child", "Owned object", de.NodeParams(parent="parent"),
                metadata={"source_path": "workers/child.py"}),
    ], metadata={"diagramStudioLayers": layers})
    plan = de.DecomposeSource(source, de.SourceDecompositionParams("source"))
    component = next(part for part in leaves(plan["root"]) if "child" in part["nodeIds"])
    with pytest.raises(ValueError, match="Show and unlock the affected layers"):
        de.SourceWorkspace(source, plan, component["id"])
    assert len(de.SourceWorkspace(source, plan)["document"]["nodes"]) == 2


def test_empty_native_scope_indexes_and_opens_without_publishing_a_blank_book():
    source = de.Diagram([])
    plan = de.DecomposeSource(source)
    assert plan["status"] == "whole"
    assert not de.SourceIndex(source)["entities"]
    assert not de.SourceWorkspace(source, plan)["document"]["nodes"]
    with pytest.raises(ValueError, match="Publication requires at least one original node"):
        de.ComposeSourcePublication(source, plan)
