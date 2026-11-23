from copy import deepcopy
import json
import math
from pathlib import Path
from runpy import run_path
from xml.etree import ElementTree
from zipfile import ZipFile

import pytest

import diagramengine as de


def source():
    def group(id, name, parent=None):
        return de.Node(id, name, de.NodeParams(shape='group', width=360, height=380, parent=parent))

    return de.Diagram([
        group('workflow', 'Processing workflow'),
        group('inputs', 'Prepare observations', 'workflow'),
        group('checks', 'Validation and results'),
        de.Node(1, 'Prepare input', de.NodeParams(parent='inputs'), metadata={'tolerance': -0.0}),
        de.Node('1', 'Reconcile observation', de.NodeParams(parent='checks')),
        de.Node('trace', 'Collect audit record', de.NodeParams(parent='checks')),
        de.Node('sink', 'Archive exact results', de.NodeParams(parent='checks')),
    ], [
        de.Edge(1, 1, '1', label='Prepared values'),
        de.Edge('1', '1', 'trace', label='Audit'),
        de.Edge('next', 'trace', 'sink'),
    ], id='calibration', title='Calibration pipeline')


def original_equal(actual, expected):
    assert actual == expected
    assert math.copysign(1, next(n for n in actual['nodes'] if n['id'] == 1)['metadata']['tolerance']) == -1


@pytest.mark.parametrize("shape", ["roundrect", "note"])
def test_derived_multiline_note_reserves_authored_paragraphs(shape):
    label = ("Batch acceptance record\n\nInstrument A-14\nQuality gate 4\n"
             "Owner review required\n\nArchive the signed record")
    diagram = de.Diagram([
        de.Node("record", label, de.NodeParams(shape=shape, width=340, height=70)),
        de.Node("sign", "Sign off"), de.Node("intake", "Collect sample"),
        de.Node("store", "Store sample"),
    ], [de.Edge("approve", "record", "sign"), de.Edge("archive", "intake", "store")])
    before = deepcopy(diagram)
    book = de.ComposePublication(diagram)
    derived = [node for page in book["pages"][:-1] for node in page["nodes"] if node["id"] == "record"]
    assert len(derived) == 1
    record = derived[0]
    assert record["label"] == label
    assert record["NodeParams"]["height"] >= len(label.splitlines()) * record["NodeStyleParams"]["font_size"] * 1.4
    assert book["pages"][-1] == diagram == before


@pytest.mark.parametrize("placement", ["banner", "rail"])
def test_editorial_publication_uses_native_geometry_and_preserves_the_review(tmp_path, placement):
    original = source()
    caption = "Prepared observations, review and exact results"
    headline_style = de.NodeStyleParams(fill="#10304F", color="#F4ECDA", font_size=32)
    frame = de.PublicationParams(width=1440, height=900, editorial=de.PublicationEditorialParams(
        placement, caption, headline_style))
    book = de.ComposePublication(original, frame)
    overview = book["pages"][0]
    framed = [node for node in overview["nodes"]
              if node["metadata"].get("publicationRole", "").startswith("editorial-")]
    native = [node["NodeParams"] for node in overview["nodes"] if node not in framed]
    heading, context = framed
    assert heading["label"] == original["title"]
    assert context["label"] == caption
    assert heading["NodeStyleParams"]["fill"] == "#10304F"
    assert context["NodeStyleParams"]["font_size"] >= frame.minimum_label
    moving, size = ("x", "width") if placement == "rail" else ("y", "height")
    assert max(node["NodeParams"][moving] + node["NodeParams"][size] for node in framed) < min(
        record[moving] for record in native)
    assert not {node["id"] for node in framed} & {endpoint for edge in overview["edges"]
                                                  for endpoint in (edge["source"], edge["target"])}
    typed_index = overview["metadata"]["publicationIndex"]
    assert {record["id"] for record in typed_index["nodes"]} == {node["id"] for node in original["nodes"]}
    assert {record["id"] for record in typed_index["edges"]} == {edge["id"] for edge in original["edges"]}
    assert typed_index["frame"]["editorial"]["placement"] == placement
    styled = de.Restyle(book, de.DesignParams(node_style=de.NodeStyleParams(fill="#FFFFFF"),
                                             typography=de.TypographyParams(body_size=13)))
    assert [de.Inspect(styled["pages"][0], node["id"]) for node in framed] == framed
    assert "editorial" not in de.ComposePublication(original)["pages"][0]["metadata"]["publicationIndex"]["frame"]
    original_equal(book["pages"][-1], original)
    persisted = tmp_path / "editorial.diagram.json"
    de.Save(book, persisted)
    assert de.Open(persisted) == book
    changed = de.Update(original, title="New calibration title")
    refreshed = de.RefreshPublication(persisted, changed)
    assert refreshed["status"] == "ready"
    updated = refreshed["publication"]["pages"][0]
    assert de.Inspect(updated, heading["id"])["label"] == changed["title"]
    assert de.Inspect(updated, context["id"])["label"] == caption
    original_equal(refreshed["publication"]["pages"][-1], changed)


def test_editorial_options_refuse_unsupported_values_and_emit_only_requested_copy():
    original = source()
    book = de.ComposePublication(original, de.PublicationParams(editorial=de.PublicationEditorialParams()))
    for page in book["pages"][:-1]:
        assert sum(node["metadata"].get("publicationRole", "").startswith("editorial-")
                   for node in page["nodes"]) == 1
    for options, reason in (
        ({"placement": "rail"}, "named PublicationEditorialParams"),
        (de.PublicationEditorialParams(placement="below"), "placement"),
        (de.PublicationEditorialParams(context=" "), "1 to 450"),
        (de.PublicationEditorialParams(context="x" * 451), "1 to 450"),
        (de.PublicationEditorialParams(context="field\n" * 64,
                                        context_style=de.NodeStyleParams(font_size=60)),
         "native panel height"),
        (de.PublicationEditorialParams(heading_style={"color": "#000000"}), "NodeStyleParams"),
    ):
        with pytest.raises(ValueError, match=reason):
            de.ComposePublication(original, de.PublicationParams(editorial=options))


def test_hierarchy_typed_relationships_and_editable_export(tmp_path):
    d = source()
    book = de.ComposePublication(d)
    original_equal(book['pages'][-1], d)
    assert de.ComposePublication(d) == book
    pages = {page['id']: page for page in book['pages']}
    index = book['pages'][0]['metadata']['publicationIndex']
    assert {entry['id'] for entry in index['nodes']} == {node['id'] for node in d['nodes']}
    homes = {entry['id']: entry['page'] for entry in index['edges']}
    assert homes[1] != homes['1']
    links = [link for page in book['pages'][:-1] for link in page['metadata']['publication']['links']]
    assert all(link['page'] in pages for link in links)
    assert sum(page['metadata']['publication']['kind'] == 'subsystem' for page in book['pages'][:-1]) >= 1
    for edge in d['edges']:
        matched = [value for page in book['pages'][:-1] for value in page['edges'] if value['id'] == edge['id']]
        assert len(matched) == 1
        assert {name: matched[0][name] for name in ('source','target','label','metadata')} == {
            name: edge[name] for name in ('source','target','label','metadata')
        }
        assert matched[0] in pages[homes[edge['id']]]['edges']
    p = tmp_path/'book.diagram.json'
    de.Save(book, p)
    original_equal(de.Open(p)['pages'][-1], d)
    namespace = {}
    exec(de.Code(book), namespace)
    assert namespace['diagram'] == book


def test_relationship_sheet_routes_around_authored_hub_ports_and_reuses_review():
    nodes = [
        de.Node(name, name, de.NodeParams(shape="group", x=x, y=0, width=900, height=1100))
        for name, x in (("prepare", 0), ("outputs", 986))
    ]
    ports = [de.Port("send", side="right", offset=.4, direction="output")]
    ports += [de.Port(f"in-{i}", side="left", offset=.1 + i * .1, direction="input") for i in range(8)]
    nodes.append(de.Node("hub", "Ar", de.NodeParams(shape="ellipse", parent="outputs", x=50, y=80,
                                                   width=100, height=115), ports=ports))
    nodes.append(de.Node("deliver", "Deploy report", de.NodeParams(parent="prepare", x=580, y=50,
                                                                  width=220, height=58)))
    edges = [de.Edge("delivery", "hub", "deliver",
                     EdgeParams=de.EdgeParams(source_port="send", routing="orthogonal"))]
    for i in (4, 7, 0, 5, 2, 6, 1, 3):
        identity = "1" if i == 1 else 1 if i == 0 else f"source-{i}"
        nodes.append(de.Node(identity, f"Supplied validation {i}",
                             de.NodeParams(parent="prepare", x=50 + i % 3 * 240, y=120 + i // 3 * 205,
                                           width=185 + i % 4 * 16, height=55),
                             ports=[de.Port("send", side="right", direction="output")]))
        edges.append(de.Edge(f"edge-{i}", identity, "hub",
                             EdgeParams=de.EdgeParams(source_port="send", target_port=f"in-{i}", routing="orthogonal"),
                             metadata={"small": math.nextafter(1., 2.), "zero": -0.0}))
    original = de.Diagram(nodes, edges, id="approval-fan", title="Reviewed sources")
    book = de.ComposePublication(original, de.PublicationParams(1440, 900, 16, 160))
    relation = next(page for page in book["pages"] if page["metadata"].get("publication", {}).get("kind") == "relationships")
    metrics = relation["metadata"]["publicationMetrics"]
    assert metrics["crossingsWithFans"] == metrics["sharedPairs"] == metrics["collisions"] == 0
    assert metrics["fit"] >= book["pages"][0]["metadata"]["publicationIndex"]["frame"]["minimum_label"]
    assert len(relation["edges"]) == len(original["edges"])
    for expected, actual in zip(original["edges"], relation["edges"]):
        assert {**actual, "EdgeParams": {**actual["EdgeParams"], "waypoints": []}} == expected
        assert len(actual["EdgeParams"]["waypoints"]) == 2
    assert relation["nodes"][0]["ports"] == next(node["ports"] for node in original["nodes"] if node["id"] == "hub")
    assert math.copysign(1, relation["edges"][1]["metadata"]["zero"]) == -1
    assert not de.CompareRevisions(original, book["pages"][-1])

    # A previously reviewed page keeps its layout when the new count is added.
    del metrics["crossingsWithFans"]
    refreshed = de.RefreshPublication(book, original)
    assert refreshed["status"] == "ready"
    pages = refreshed["publication"]["pages"]
    reused = pages[0]["metadata"]["publicationIndex"]["reusedPages"]
    page = next(item for item in pages if item["id"] == relation["id"])
    assert relation["id"] in reused
    assert page["nodes"] == relation["nodes"] and page["edges"] == relation["edges"]
    assert page["metadata"]["publicationMetrics"]["crossingsWithFans"] == 0


def test_refresh_reuses_untouched_views_and_refuses_conflicts(tmp_path):
    d = source()
    book = de.ComposePublication(d)
    original = deepcopy(book)
    index = book['pages'][0]['metadata']['publicationIndex']
    stable = next(item['page'] for item in index['nodes'] if item['id']==1)
    page = next(page for page in book['pages'] if page['id']==stable)
    page['nodes'][0]['NodeParams']['x'] += 13
    incoming = de.Update(d,'sink',label='Archive calibrated results')
    reviewed = de.Update(d,1,NodeStyleParams=de.NodeStyleParams(fill='#2C333B'))
    result = de.RefreshPublication(book, incoming)
    assert result['status'] == 'ready'
    assert any(change.get('id') == 'sink' for change in result['sourceChanges'])
    assert stable in result['publication']['pages'][0]['metadata']['publicationIndex']['reusedPages']
    assert next(page for page in result['publication']['pages'] if page['id']==stable)['nodes'] == page['nodes']
    reconciled = de.RefreshPublication(book, incoming, reviewed=reviewed)
    assert reconciled['status'] == 'ready'
    assert next(node for node in reconciled['publication']['pages'][-1]['nodes']
                if node['id']==1)['NodeStyleParams']['fill'] == '#2C333B'
    visual = de.Update(d,'sink',label='Archive validated samples')
    conflict = de.RefreshPublication(book, incoming, reviewed=visual)
    assert conflict['status']=='conflict' and conflict['publication'] is None
    assert conflict['conflict']['operation']['id']=='sink'
    decision = [{'conflict': conflict['conflict'], 'choice': 'visual'}]
    resolved = de.RefreshPublication(book, incoming, reviewed=visual, decisions=decision)
    assert resolved['status'] == 'ready'
    assert de.Inspect(resolved['publication']['pages'][-1], 'sink')['label'] == 'Archive validated samples'
    assert stable in resolved['publication']['pages'][0]['metadata']['publicationIndex']['reusedPages']
    saved = tmp_path / 'reviewed-publication.diagram.json'
    de.Save(resolved['publication'], saved)
    reopened = de.Open(saved)
    next_source = de.Update(incoming, title='Following source release')
    continued = de.RefreshPublication(reopened, next_source)
    assert continued['status'] == 'ready'
    assert de.Inspect(continued['publication']['pages'][-1], 'sink')['label'] == 'Archive validated samples'
    assert continued['publication']['pages'][-1]['title'] == 'Following source release'
    stale = de.RefreshPublication(book, de.Update(incoming, 'sink', label='Later release'),
                                  reviewed=visual, decisions=decision)
    assert stale['status'] == 'conflict' and stale['publication'] is None
    assert book['pages'][-1] == original['pages'][-1]
    with pytest.raises(ValueError, match='max_pages'):
        de.ComposePublication(d,de.PublicationParams(max_pages=2))


def test_refresh_carries_compatible_page_reviews_alongside_source_evidence(tmp_path):
    before = source()
    book = de.ComposePublication(before)
    index = book["pages"][0]["metadata"]["publicationIndex"]
    page_id = next(entry["page"] for entry in index["nodes"] if entry["id"] == "trace")
    page = next(page for page in book["pages"] if page["id"] == page_id)
    sink = next(node for node in page["nodes"] if node["id"] == "sink")
    sink["NodeParams"]["x"] += 11
    sink["NodeStyleParams"]["fill"] = "#A1B2CF"
    edge = next(edge for edge in page["edges"] if edge["id"] == "next")
    edge["EdgeParams"]["waypoints"] = [[-0.0, 248.5], [257.25, 248.5]]
    reviewed = deepcopy(book)
    path = tmp_path / "reviewed.diagram.json"
    de.Save(reviewed, path)
    metadata = {"source_value": [-0.0, math.nextafter(1.0, 2.0)]}
    incoming = de.Update(before, "trace", label="Collect audit event", metadata=metadata)
    incoming = de.Update(incoming, "next", kind="edge", metadata={"source_field": "linked work"})

    result = de.RefreshPublication(de.Open(path), incoming)
    assert result["status"] == "ready"
    publication = result["publication"]
    refresh_index = publication["pages"][0]["metadata"]["publicationIndex"]
    assert page_id in result["changedPages"]
    assert page_id in refresh_index["retainedLayouts"]
    assert page_id not in refresh_index.get("rebuiltLayouts", [])
    carried = next(page for page in publication["pages"] if page["id"] == page_id)
    assert de.Inspect(carried, "sink") == sink
    exact_edge = de.Inspect(carried, "next", kind="edge")
    assert exact_edge["EdgeParams"] == edge["EdgeParams"]
    assert math.copysign(1, exact_edge["EdgeParams"]["waypoints"][0][0]) == -1
    assert exact_edge["metadata"] == {"source_field": "linked work"}
    updated = de.Inspect(carried, "trace")
    assert updated["label"] == "Collect audit event"
    assert math.copysign(1, updated["metadata"]["source_value"][0]) == -1
    assert updated["metadata"]["source_value"][1] == math.nextafter(1.0, 2.0)
    assert publication["pages"][-1] == incoming
    assert de.Open(path) == reviewed

    # A source endpoint change requires a fresh layout instead of walking the
    # reviewed path over to a different target.
    rerouted = de.Update(incoming, "next", kind="edge", target_id="1")
    revised = de.RefreshPublication(publication, rerouted)
    revised_index = revised["publication"]["pages"][0]["metadata"]["publicationIndex"]
    assert page_id in revised_index["rebuiltLayouts"]
    assert page_id not in revised_index.get("retainedLayouts", [])
    assert de.Inspect(revised["publication"]["pages"][-1], "next", kind="edge")["target"] == "1"


def test_refresh_reports_projection_rebuild_when_reviewed_text_box_no_longer_fits():
    original = de.Diagram([de.Node("item", "Stage 1")], id="workflow")
    book = de.ComposePublication(original)
    page = book["pages"][0]
    node, = page["nodes"]
    node["NodeParams"].update(width=84, height=60)
    node["NodeStyleParams"]["font_size"] = 18
    incoming = de.Update(original, "item", label="Complete validation of submitted documents")
    result = de.RefreshPublication(book, incoming)
    assert result["status"] == "ready"
    updated = result["publication"]["pages"][0]
    assert page["id"] in updated["metadata"]["publicationIndex"]["rebuiltLayouts"]
    assert de.Inspect(updated, "item")["NodeParams"]["width"] > 84
    assert de.Inspect(updated, "item")["label"] == incoming["nodes"][0]["label"]



def test_refresh_retains_coastal_review_across_source_revisions(tmp_path):
    example = Path(__file__).resolve().parents[1] / "examples" / "design-system.py"
    initial = run_path(str(example))["diagram"]()
    initial["metadata"]["source_revision"] = "A"

    def node(diagram, identity):
        return next(item for item in diagram["nodes"] if item["id"] == identity)

    def fill(diagram, identity, color):
        style = node(diagram, identity)["NodeStyleParams"] | {"fill": color}
        return de.Update(diagram, identity, NodeStyleParams=de.NodeStyleParams(**style))

    reviewed = fill(initial, 1, "#C2185B")
    node(reviewed, 1)["NodeParams"]["x"] += 17
    reviewed["nodes"][3:5] = reversed(reviewed["nodes"][3:5])
    first_source = de.Update(initial, "snapshot", label="Released snapshot B")
    first_source["metadata"]["source_revision"] = "B"

    book = de.ComposePublication(initial)
    first = de.RefreshPublication(book, first_source, reviewed=reviewed)
    assert first["status"] == "ready"
    saved = tmp_path / "coastal-publication.diagram.json"
    de.Save(first["publication"], saved)
    previous = de.Open(saved)
    assert node(previous["pages"][-1], 1)["NodeStyleParams"]["fill"] == "#C2185B"

    same_source = de.Open(first_source)
    same_source["metadata"] = dict(reversed(same_source["metadata"].items()))
    unchanged = de.RefreshPublication(previous, same_source)
    assert unchanged["status"] == "ready"
    assert unchanged["sourceChanges"] == [] and unchanged["changedPages"] == []
    assert unchanged["publication"]["pages"][-1] == previous["pages"][-1]

    second_source = de.Update(first_source, "reader", label="Read-only explorer C")
    second_source["metadata"]["source_revision"] = "C"
    additional_review = fill(previous["pages"][-1], "1", "#467A71")
    second = de.RefreshPublication(previous, second_source, reviewed=additional_review)
    assert second["status"] == "ready"
    accepted = second["publication"]["pages"][-1]
    expected = fill(second_source, 1, "#C2185B")
    expected = fill(expected, "1", "#467A71")
    node(expected, 1)["NodeParams"]["x"] += 17
    expected["nodes"][3:5] = reversed(expected["nodes"][3:5])
    assert accepted == expected
    assert [item["id"] for item in accepted["nodes"][3:5]] == ["1", 1]
    assert {item["id"] for item in second["reviewedChanges"] if "id" in item} == {1, "1"}
    values = node(accepted, 1)["metadata"]["numerical_witness"]
    assert math.copysign(1, values[0]) == -1 and values[1] == math.nextafter(1.0, 2.0)
    assert second["sourceChanges"] == de.CompareRevisions(first_source, second_source)
    assert accepted["metadata"]["source_revision"] == "C"

    competing = fill(second_source, 1, "#194E7D")
    refused = de.RefreshPublication(previous, competing)
    assert refused["status"] == "conflict" and refused["publication"] is None
    conflict = refused["conflict"]
    assert conflict["operation"]["id"] == 1 and conflict["operation"]["path"] == ["NodeStyleParams", "fill"]
    assert (conflict["operation"]["before"], conflict["operation"]["after"], conflict["incoming"]) == (
        "#6B481F", "#C2185B", "#194E7D",
    )
    assert de.Open(saved) == previous

    altered = de.Open(previous)
    altered["pages"][-1]["title"] = "Edited outside this review"
    with pytest.raises(ValueError, match="source receipt does not match the saved appendix"):
        de.RefreshPublication(altered, second_source)



def test_refresh_receipt_preserves_deep_native_metadata():
    data = [-0.0, math.nextafter(1.0, 2.0)]
    for _ in range(24):
        data = {"value": data}
    private = "Unapproved internal station note"
    base = de.Diagram([de.Node("monitor", "Monitor")], id="nested-refresh",
                      metadata={"depth": data, "source_note": private})
    reviewed = de.Update(base, metadata={"depth": data, "review": "Accepted"})
    first_source = de.Update(base, "monitor", label="Monitor observed inputs")
    first = de.RefreshPublication(de.ComposePublication(base), first_source, reviewed=reviewed)
    assert first["status"] == "ready"
    second = de.RefreshPublication(first["publication"], first_source)
    assert second["status"] == "ready" and second["sourceChanges"] == []
    tracked = second["publication"]
    accepted = tracked["pages"][-1]
    assert accepted["metadata"]["review"] == "Accepted"
    assert private in tracked["pages"][0]["metadata"]["publicationIndex"]["sourceReceipt"]["restore"]
    assert private not in json.dumps(accepted)
    clean = de.ComposePublication(accepted)
    assert "sourceReceipt" not in clean["pages"][0]["metadata"]["publicationIndex"]
    assert private not in json.dumps(clean)
    value = second["reviewedChanges"][0]["before"]["depth"]
    for _ in range(24):
        value = value["value"]
    assert math.copysign(1, value[0]) == -1 and value[1] == math.nextafter(1.0, 2.0)


def test_publication_roles_keep_source_appearance_and_exact_values():
    d = source()
    book = de.ComposePublication(d)
    design = de.DesignParams(theme=de.ThemeParams(mode='ink'),
        section_style=de.NodeStyleParams(fill='#364C7F',font_size=18),
        reference_style=de.NodeStyleParams(fill='#453C6B',font_size=18))
    styled = de.Restyle(book, design)
    original_equal(styled['pages'][-1], d)
    assert styled['pages'][0]['ThemeParams']['mode']=='ink'
    assert {n['NodeStyleParams']['fill'] for n in styled['pages'][0]['nodes']} >= {'#364C7F','#453C6B'}


def test_explicit_structural_analysis_is_opt_in():
    d = de.Update(source(), nodes=[de.Node('unused', 'Unused sensor')], edges=[de.Edge('shortcut','1','sink')])
    edges = [e['id'] for e in d['edges']]
    assert 'structure' not in de.AnalyzeDependencies(d, edges)
    result = de.AnalyzeDependencies(d, edges, structure=True)['structure']
    assert result['orphans'] == ['unused']
    assert result['cross_subsystem'] == [{
        'id':1,'prerequisite':1,'dependent':'1','prerequisite_group':'workflow','dependent_group':'checks'
    }]
    assert result['critical_edges'] == [1,'1','next']
    assert result['critical_review'] == {'checked':4,'selected':4,'complete':True}


def test_compact_relationship_pages_keep_every_interleaved_connection():
    groups = [de.Node(name, name.title(), de.NodeParams(shape="group", width=420, height=400))
              for name in ("outcomes", "intake")]

    def component(name, group):
        return de.Node(name, name, de.NodeParams(parent=group, width=130, height=70))

    nodes = groups + [component(f"service-{i}", "intake") for i in range(7)] + [
        component(f"report-{i}-{j}", "outcomes") for i in range(7) for j in range(6)
    ]
    edges = [de.Edge(f"link-{i}-{j}", f"service-{i}", f"report-{i}-{j}",
                     metadata={"zero": -0.0}) for j in range(6) for i in range(7)]
    source = de.Diagram(nodes, edges, id="intake-links")
    book = de.ComposePublication(source, de.PublicationParams(max_pages=8))
    details = [page for page in book["pages"][:-1]
               if page["metadata"]["publication"]["kind"] == "relationships"]
    assert len(book["pages"]) == 8 and len(details) == 2
    assert book["pages"][-1] == source
    witnessed = [edge for page in details for edge in page["edges"]]
    assert len(witnessed) == len(edges)
    assert {(edge["id"], edge["source"], edge["target"]) for edge in witnessed} == {
        (edge["id"], edge["source"], edge["target"]) for edge in edges
    }
    assert all(math.copysign(1, edge["metadata"]["zero"]) == -1 for edge in witnessed)
    assert de.ComposePublication(source, de.PublicationParams(max_pages=8)) == book


def test_portrait_typography_recovers_a_dense_dependency_view_and_preserves_review():
    labels = [
        "cli.mjs", "commands.js", "diagram-host.js", "handoff.mjs", "main.mjs",
        "operator-assist.mjs", "operator-goals.mjs", "project-history.mjs", "project.mjs",
        "read-file.mjs", "references.mjs", "renderer.js", "runner.mjs",
        "workspace-layout.js", "workspace-preferences.mjs",
    ]
    identities = [1, "1", *range(2, len(labels))]
    links = [
        (0, 3), (0, 8), (0, 10), (0, 12), (3, 8), (3, 9), (4, 3), (4, 8),
        (4, 10), (4, 12), (4, 14), (5, 6), (8, 7), (8, 9), (8, 10), (10, 9),
        (11, 1), (11, 5), (11, 6), (11, 13), (12, 8), (12, 9), (13, 14),
    ]
    nodes = [de.Node("host", "Desktop host", de.NodeParams(shape="group", width=600, height=480))]
    nodes.extend(
        de.Node(identity, label, de.NodeParams(parent="host", width=220, height=65),
                de.NodeStyleParams(font_size=18), metadata={"zero": -0.0})
        for identity, label in zip(identities, labels)
    )
    edges = [de.Edge(f"dep-{i}", identities[u], identities[v]) for i, (u, v) in enumerate(links)]
    diagram = de.Diagram(nodes, edges, id="desktop-host-dependencies")
    frame = de.PublicationParams(width=900, height=1260, minimum_label=16)
    book = de.ComposePublication(diagram, frame)
    assert len(book["pages"]) == 3
    detail = book["pages"][1]
    metrics = detail["metadata"]["publicationMetrics"]
    assert metrics["fit"] >= frame.minimum_label
    assert metrics["collisions"] == 0 and metrics["crossings"] <= 18
    assert [node["id"] for node in detail["nodes"]] == identities
    assert [(e["id"], e["source"], e["target"]) for e in detail["edges"]] == [
        (e["id"], e["source"], e["target"]) for e in diagram["edges"]
    ]
    assert book["pages"][-1] == diagram
    assert math.copysign(1, book["pages"][-1]["nodes"][1]["metadata"]["zero"]) == -1
    assert all(node["NodeStyleParams"]["font_size"] == 18 for node in diagram["nodes"][1:])

    larger = de.ComposePublication(
        diagram, de.PublicationParams(width=900, height=1260, minimum_label=23)
    )
    large_detail = larger["pages"][1]
    large_metrics = large_detail["metadata"]["publicationMetrics"]
    assert larger["pages"][-1] == diagram
    assert large_metrics["fit"] >= frame.minimum_label
    assert large_metrics["collisions"] == 0

    detail["nodes"][0]["NodeParams"]["x"] += 13
    detail["nodes"][0]["NodeStyleParams"]["font_size"] -= 2
    reviewed = deepcopy(detail["nodes"])
    refreshed = de.RefreshPublication(book, diagram)
    assert refreshed["status"] == "ready"
    assert refreshed["publication"]["pages"][1]["nodes"] == reviewed
    assert detail["id"] in refreshed["publication"]["pages"][0]["metadata"]["publicationIndex"]["reusedPages"]

def test_publication_fits_typed_card_bodies_and_retains_original_geometry():
    fixture = run_path(str(Path(__file__).with_name("publication_typed_compartments_fixture.py")))
    for title, original in fixture["witnesses"]().items():
        baseline = deepcopy(original)
        book = de.ComposePublication(original, fixture["FRAME"])
        nodes = {value["id"]: value for value in original["nodes"]}
        derived = book["pages"][:-1]
        cards = [value for page in derived for value in page["nodes"]
                 if value["NodeContentParams"]["kind"] in ("service", "erd-entity")]
        originals = [value for value in original["nodes"]
                     if value["NodeContentParams"]["kind"] in ("service", "erd-entity")]
        assert {card["id"] for card in cards} == {card["id"] for card in originals}, title
        for card in cards:
            old = nodes[card["id"]]
            # The supplied text fits on multiple lines at the publication font.
            assert card["NodeParams"]["height"] > old["NodeParams"]["height"], card["label"]
            assert card["NodeContentParams"] == old["NodeContentParams"]
            assert card["ports"] == old["ports"]
            assert math.copysign(1, card["metadata"]["calibration"][0]) == -1
            assert card["metadata"]["calibration"][1] == 1.0000000000000002
        all_edges = [edge for page in derived for edge in page["edges"]]
        for edge in original["edges"]:
            found = [value for value in all_edges if value["id"] == edge["id"]]
            assert len(found) == 1
            assert (found[0]["source"], found[0]["target"]) == (edge["source"], edge["target"])
            for role in ("source_port", "target_port"):
                assert found[0]["EdgeParams"][role] == edge["EdgeParams"][role]
        assert original == baseline
        assert book["pages"][-1] == baseline


def test_publication_widens_the_wrapped_projection_and_preserves_typed_routes(tmp_path):
    fields = [
        "observationIdentifier", "observationRevision", "sourceCalibrationIdentifier",
        "externalCalibrationRecord", "measurementBounds", "measurementUncertaintyMethod",
        "reconciliationEvidenceReference", "approvedObservationSeries", "requiredReviewDisposition",
        "releaseValidationClassification", "comparisonSpecification", "referenceIntervalSource",
    ]
    record = de.Node(
        1, "Measurement record", de.NodeParams(x=24, y=24, width=230, height=140),
        ports=[de.Port("report", side="right", direction="output")],
        NodeContentParams=de.NodeContentParams(
            kind="erd-entity", details="\n".join(f"{field} · string" for field in fields),
        ),
        metadata={"exact": 1.0000000000000002, "zero": -0.0},
    )
    review = de.Node(
        "1", "Review", de.NodeParams(x=374, y=52, width=180, height=72),
        ports=[de.Port("record", side="left", direction="input")],
    )
    edge = de.Edge(
        1, 1, "1",
        EdgeParams=de.EdgeParams(
            routing="orthogonal", source_port="report", target_port="record",
            waypoints=[(313.125, 94), (313.125, 88)],
        ),
    )
    source = de.Diagram([record, review], [edge], id="measured-card")
    before = json.dumps(source, ensure_ascii=False)
    book = de.ComposePublication(source, de.PublicationParams(width=1320, height=980, minimum_label=22))
    index = book["pages"][0]["metadata"]["publicationIndex"]
    home = next(item["page"] for item in index["nodes"] if item["id"] == 1)
    page = next(page for page in book["pages"] if page["id"] == home)
    projected = next(node for node in page["nodes"] if node["id"] == 1)
    assert projected["NodeParams"]["width"] > record["NodeParams"]["width"]
    assert projected["NodeContentParams"] == record["NodeContentParams"]
    assert json.dumps(book["pages"][-1], ensure_ascii=False) == before
    assert json.dumps(source, ensure_ascii=False) == before
    [derived] = [e for page in book["pages"][:-1] for e in page["edges"] if e["id"] == 1]
    assert (derived["source"], derived["target"]) == (1, "1")
    assert (derived["EdgeParams"]["source_port"], derived["EdgeParams"]["target_port"]) == ("report", "record")

    path = tmp_path / "derived.pptx"
    de.Export(page, path)
    ns = {"p": "http://schemas.openxmlformats.org/presentationml/2006/main",
          "a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
    with ZipFile(path) as archive:
        drawing = ElementTree.fromstring(archive.read("ppt/slides/slide1.xml"))
        names = {item.get("name"): item.get("id") for item in drawing.findall(".//p:cNvPr", ns)}
        assert "DE details n:1" in names
        connection = drawing.find(".//p:cNvCxnSpPr", ns)
        assert connection.find("a:stCxn", ns).get("id") == names["DE node n:1"]
        assert connection.find("a:endCxn", ns).get("id") == names["DE node s:1"]
        assert not drawing.findall(".//p:pic", ns)


def test_review_export_binds_exact_previous_book_and_conflict(tmp_path):
    before = source()
    book = de.ComposePublication(before)
    reviewed = de.Update(before, "sink", label="Retain reviewed archive")
    incoming = de.Update(before, "sink", label="Archive incoming data")
    conflict = de.RefreshPublication(book, incoming, reviewed=reviewed)
    assert conflict["status"] == "conflict"
    saved = tmp_path / "previous.diagram.json"
    de.Save(book, saved)
    reopened = de.Open(saved)
    reordered = {key: reopened[key] for key in reversed(reopened)}
    html = tmp_path / "review.html"
    de.ExportPublicationReview(reordered, conflict, html)
    assert "Publication review" in html.read_text(encoding="utf-8")

    stale = deepcopy(book)
    # Signed zero changes the source record even though Python equality treats
    # the two values as equal. The publication and source identities stay exact.
    node = next(node for node in stale["pages"][-1]["nodes"] if type(node["id"]) is int)
    node["metadata"]["tolerance"] = 0.0
    output = tmp_path / "refused.html"
    with pytest.raises(ValueError, match="does not match the previous book"):
        de.ExportPublicationReview(stale, conflict, output)
    assert not output.exists()

    other = de.RefreshPublication(stale, incoming, reviewed=reviewed)
    spliced = deepcopy(conflict)
    spliced["reviewReceipt"]["previousSha256"] = other["reviewReceipt"]["previousSha256"]
    with pytest.raises(ValueError, match="does not match the proposed result"):
        de.ExportPublicationReview(stale, spliced, output)
    assert not output.exists()

    altered = deepcopy(conflict)
    altered["conflict"]["incoming"] = "Different proposed value"
    with pytest.raises(ValueError, match="does not match the proposed result"):
        de.ExportPublicationReview(book, altered, output)
    assert not output.exists()

    legacy = {key: value for key, value in conflict.items() if key != "reviewReceipt"}
    with pytest.raises(ValueError, match="current publication review receipt"):
        de.ExportPublicationReview(book, legacy, output)
    assert not output.exists()

    decision = {"conflict": conflict["conflict"], "choice": "visual"}
    accepted = de.RefreshPublication(reopened, incoming, reviewed=reviewed, decisions=[decision])
    assert accepted["status"] == "ready"
    assert accepted["reviewReceipt"]["previousSha256"] == conflict["reviewReceipt"]["previousSha256"]
    assert accepted["reviewReceipt"]["resultSha256"] != conflict["reviewReceipt"]["resultSha256"]
    assert de.Inspect(accepted["publication"]["pages"][-1], "sink")["label"] == "Retain reviewed archive"
    accepted_path = tmp_path / "accepted.diagram.json"
    de.Save(accepted["publication"], accepted_path)
    accepted["publication"] = de.Open(accepted_path)
    de.ExportPublicationReview(saved, accepted, html)

    changed = deepcopy(accepted)
    changed["publication"]["title"] = "Different accepted book with the same identities"
    with pytest.raises(ValueError, match="does not match the proposed result"):
        de.ExportPublicationReview(saved, changed, output)
    assert not output.exists()


def test_refresh_rebinds_only_rendered_presentation_on_new_pages(tmp_path):
    original = source()
    previous = de.ComposePublication(original)
    incoming = de.Update(original, nodes=[
        de.Node("operators", "Downstream operators", de.NodeParams(shape="group")),
        de.Node("monitor", "Monitor readings", de.NodeParams(parent="operators")),
    ])
    proposal = de.RefreshPublication(previous, incoming)
    previous_ids = {page["id"] for page in previous["pages"]}
    final = deepcopy(proposal["publication"])
    index = next(i for i, page in enumerate(final["pages"]) if page["id"] not in previous_ids)
    frame = final["pages"][0]["metadata"]["publicationIndex"]["frame"]
    trial = de._kernel(dict(operation="refineSourceDeliveryPage", page=final["pages"][index],
                            frame=frame, kind="typography"), "node")
    assert trial["changedIds"]
    final["pages"][index] = trial["page"]

    def bind(candidate):
        return de._kernel(dict(operation="finalizePublicationReview", previous=previous,
                               proposal=proposal, selected=candidate), "node")

    with pytest.raises(ValueError, match="does not match the proposed result"):
        de.ExportPublicationReview(previous, {**proposal, "publication": final}, tmp_path / "stale.html")
    rebound = {**proposal, "publication": final, "reviewReceipt": bind(final)}
    assert rebound["reviewReceipt"]["resultSha256"] != proposal["reviewReceipt"]["resultSha256"]
    de.ExportPublicationReview(previous, rebound, tmp_path / "fresh.html")
    original_equal(final["pages"][-1], incoming)
    new_page = final["pages"][index]
    report = de._kernel(dict(operation="verifyPublicationReview", previous=previous, proposal=rebound), "node")
    assert report["newPages"] == [new_page["id"]]
    removed = de.RefreshPublication(final, original)
    report = de._kernel(dict(operation="verifyPublicationReview", previous=final, proposal=removed), "node")
    assert report["removedPageTitles"] == [{"id": new_page["id"], "title": new_page["title"]}]

    for i, modification in ((index, "changed declared label"), (0, "changed protected page"),
                            (len(final["pages"]) - 1, "changed source archive")):
        invalid = deepcopy(final)
        invalid["pages"][i]["nodes"][0]["label"] = modification
        with pytest.raises(ValueError, match="changed the reviewed publication structure or protected pages"):
            bind(invalid)


def test_rebuilt_publication_replays_compatible_paint_through_typed_topology_change(tmp_path):
    original = de.Diagram(
        [de.Node("root", "Source records"), de.Node(1, "Calibration"), de.Node("1", "Inspection")],
        [de.Edge("primary", "root", 1, label="Calibrate"),
         de.Edge("secondary", "root", "1", label="Inspect")],
        id="reviewed-colors",
    )
    book = de.ComposePublication(original)
    page = book["pages"][0]
    numeric = next(n for n in page["nodes"] if type(n["id"]) is int)
    numeric["NodeStyleParams"].update(fill="#62294F", color="#FFFFFF")
    numeric["NodeParams"]["x"] += 19.25
    textual = next(n for n in page["nodes"] if n["id"] == "1")
    textual["NodeStyleParams"]["border_color"] = "#F0BF75"
    primary, secondary = page["edges"]
    primary["EdgeStyleParams"]["label_color"] = "#293B64"
    primary["EdgeParams"]["waypoints"] = [[12.25, 340], [175.5, 340]]
    secondary["EdgeStyleParams"]["color"] = "#166278"

    incoming = de.Update(original, "1", NodeStyleParams=de.NodeStyleParams(border_color="#996122"))
    incoming = de.Update(incoming, nodes=[de.Node("archive", "Archive evidence")])
    incoming = de.Update(incoming, "secondary", kind="edge", target_id="archive")
    incoming = de.Update(incoming, edges=[de.Edge("follow", "archive", "1")])
    generated = de.ComposePublication(incoming)["pages"][0]
    saved = tmp_path / "reviewed.diagram.json"
    de.Save(book, saved)
    review = de.RefreshPublication(de.Open(saved), incoming)
    assert review["status"] == "ready"
    result, source = review["publication"]["pages"]
    assert source == incoming and de.Open(saved) == book
    assert [node["NodeParams"] for node in result["nodes"]] == [node["NodeParams"] for node in generated["nodes"]]
    assert [edge["EdgeParams"] for edge in result["edges"]] == [edge["EdgeParams"] for edge in generated["edges"]]
    assert de.Inspect(result, 1)["NodeStyleParams"]["fill"] == "#62294F"
    assert de.Inspect(result, 1)["NodeStyleParams"]["color"] == "#FFFFFF"
    assert de.Inspect(result, "1")["NodeStyleParams"]["border_color"] == "#996122"
    assert de.Inspect(result, "primary", kind="edge")["EdgeStyleParams"]["label_color"] == "#293B64"
    assert de.Inspect(result, "secondary", kind="edge")["EdgeStyleParams"]["color"] is None
    index = result["metadata"]["publicationIndex"]
    assert index["rebuiltLayouts"] == [result["id"]]
    assert index["paintReview"] == [{
        "page": result["id"],
        "retained": [{"kind": "nodes", "id": 1, "fields": ["fill", "color"]},
                     {"kind": "edges", "id": "primary", "fields": ["label_color"]}],
        "sourceOverlaps": [{"kind": "nodes", "id": "1", "fields": ["border_color"]}],
    }]
