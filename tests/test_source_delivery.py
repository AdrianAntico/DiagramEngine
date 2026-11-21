"""Select source publications using verified native browser output."""

from copy import deepcopy
from importlib.util import find_spec
import json
import math
import os
from time import monotonic
from types import SimpleNamespace

import pytest

import diagramengine as de
from diagramengine.source_delivery import (
    SelectSourcePublication,
    SourceDeliveryParams,
    _admission,
    _delivery_findings,
    _design_diagnosis,
    _difference,
    _repair_seed,
    _refine,
    _validate_book,
)


def source():
    return de.Diagram(
        [de.Node(1, "Gateway", de.NodeParams(x=10.0, y=0, width=190, height=64),
                 metadata={"zero": -0.0, "ulp": math.nextafter(1.0, 2.0)}),
         de.Node("1", "Search", de.NodeParams(x=300, y=0, width=165, height=64)),
         de.Node("database", "Record store", de.NodeParams(x=610, y=0, width=180, height=64))],
        [de.Edge(1, 1, "1", label="request"), de.Edge("1", "1", "database", label="query")],
        id="request-path",
    )


def measurements(crossings=14, pages=5, smallest=16, complete=True):
    return {
        "pageCount": pages, "relationshipPages": 1, "overviewCrossings": 0,
        "overviewMinimumPx": 22, "overviewBelowSizeShare": 0, "minimumLabelPx": 16, "complete": complete,
        "crossingPairs": crossings,
        "sharedPairs": 0, "crowdedChannelPairs": 0, "worstPageCrossings": crossings,
        "structural": {"meanLinkSteps": 1.2, "meanRelationshipLinkSteps": 2,
                       "relationshipsWithinOneLink": 0, "editableRelationships": 12},
        "text": {"clipped": 0, "covered": 0, "lowContrast": 0, "unassessedClips": 0,
                 "captionRouteConflicts": 0, "distantCaptions": 0, "splitWords": 0,
                 "small": 0, "smallShare": .1, "smallestPx": smallest},
    }


def test_source_delivery_blocks_native_changes_and_unverified_tradeoffs(tmp_path):
    original = source()
    draft = de.ComposePublication(original)
    assert _validate_book(draft, original)["editableRelationships"] == 2
    corrupted = deepcopy(draft)
    corrupted["pages"][-1]["nodes"][0]["metadata"]["zero"] = 0.0
    with pytest.raises(ValueError, match="exact source appendix"):
        _validate_book(corrupted, original)
    changed = deepcopy(draft)
    edge = next(edge for page in changed["pages"][:-1] for edge in page["edges"] if edge["id"] == 1)
    edge["target"] = 1
    with pytest.raises(ValueError, match="original relationship"):
        _validate_book(changed, original)
    with pytest.raises(ValueError, match="whole number"):
        SelectSourcePublication(original, SourceDeliveryParams=SourceDeliveryParams(max_candidates=True))
    with pytest.raises(ValueError, match="objective must be balanced, briefing, trace or flow"):
        SelectSourcePublication(original, SourceDeliveryParams=SourceDeliveryParams(objective="other"))
    with pytest.raises(ValueError, match="new directory"):
        SelectSourcePublication(original, evidence=tmp_path)

    baseline = measurements()
    assert _difference(measurements(crossings=4, pages=8), baseline)["accepted"]
    def rejection(**kwargs):
        return _difference(measurements(crossings=4, **kwargs), baseline)

    assert not rejection(pages=13)["accepted"]
    assert not rejection(smallest=10)["accepted"]
    assert not rejection(complete=False)["accepted"]
    roomy = {**baseline, "overviewMinimumPx": 32}
    compact = {**measurements(crossings=4), "overviewMinimumPx": 18}
    assert _difference(compact, roomy)["accepted"]
    compact["overviewMinimumPx"] = 14
    assert not _difference(compact, roomy)["accepted"]
    revised = measurements(crossings=3)
    revised["text"]["captionRouteConflicts"] = 1
    assert not _difference(revised, baseline)["accepted"]
    whole = {"summary": baseline}
    candidate = {"summary": revised}
    assert _repair_seed([("alternative", candidate)], "whole", whole, whole) == ("alternative", candidate)
    revised["text"]["covered"] = 1
    assert _repair_seed([("alternative", candidate)], "whole", whole, whole) == ("whole", whole)


def test_source_delivery_keeps_minor_wrapping_visible_and_preserves_material_gates():
    baseline = {"id": "whole", "summary": measurements(crossings=44, smallest=14)}
    baseline["summary"]["text"]["splitWords"] = 2
    incumbent = {"id": "fewer-wraps", "summary": measurements(crossings=42, smallest=13)}
    candidate = {"id": "readable-routes", "summary": measurements(crossings=8, smallest=17)}
    candidate["summary"]["text"]["splitWords"] = 2
    accepted = _admission(candidate, incumbent, baseline)
    assert accepted["accepted"]
    assert accepted["permittedTradeoffs"]
    baseline["summary"]["text"]["splitWords"] = 0
    against_whole = _admission(candidate, baseline, baseline)
    assert against_whole["accepted"] and against_whole["baseline"]["permittedTradeoffs"]
    assert _admission(candidate, incumbent, baseline)["accepted"]
    assert not _admission(candidate, incumbent, baseline, local=True)["accepted"]
    assert [finding["metric"] for finding in _delivery_findings(candidate["summary"])] == ["splitWords"]
    too_many_wraps = deepcopy(candidate)
    too_many_wraps["summary"]["text"]["splitWords"] = 3
    assert not _admission(too_many_wraps, baseline, baseline)["accepted"]
    candidate["summary"]["text"]["covered"] = 1
    assert not _admission(candidate, incumbent, baseline)["accepted"]
    candidate["summary"]["complete"] = False
    assert _delivery_findings(candidate["summary"])[0]["metric"] == "coverage"


def test_reading_objectives_can_change_selection_without_waiving_quality():
    baseline = {"id": "whole", "summary": measurements()}
    baseline["summary"].update(overviewMinimumPx=14, overviewBelowSizeShare=.25)
    candidate = deepcopy(baseline)
    candidate["id"] = "branch"
    candidate["summary"].update(overviewMinimumPx=16, overviewBelowSizeShare=0)
    decision = _admission(candidate, baseline, baseline, objective="briefing")
    assert decision["accepted"] and decision["objectiveComparison"]["deltas"]["overviewBelowSizeShare"] == -.25
    assert not _admission(candidate, baseline, baseline)["accepted"]
    assert not _admission(candidate, baseline, baseline, objective="trace")["accepted"]
    candidate["summary"]["structural"].update(meanRelationshipLinkSteps=1, relationshipsWithinOneLink=12)
    decision = _admission(candidate, baseline, baseline, objective="trace")
    assert decision["accepted"] and decision["objectiveComparison"]["deltas"]["relationshipsWithinOneLink"] == 12
    candidate["summary"]["text"]["covered"] = 1
    for objective in ("briefing", "trace"):
        assert not _admission(candidate, baseline, baseline, objective=objective)["accepted"]
    candidate["summary"]["text"]["covered"] = 0
    assert not _admission(baseline, candidate, candidate, objective="trace")["accepted"]


def test_local_refinement_targets_the_publication_objective(monkeypatch):
    plate = {"id": "summary-link", "width": 88, "height": 22}
    overview = {
        "id": "overview",
        "text": {"covered": 1, "clipped": 0, "small": 0, "splitWords": 1,
                 "captionRouteConflicts": 0, "distantCaptions": 0},
        "renderedRoutes": {"crossingPairCount": 0, "crowdedChannelPairCount": 0},
        "captionPlates": [plate],
        "findings": [{"kind": "edge", "id": "summary-link", "issues": ["covered-text"]},
                     {"kind": "node", "id": "section-a", "issues": ["split-word"]}],
    }
    details = {**overview, "id": "details", "text": {**overview["text"], "clipped": 8, "covered": 0}}
    connectors = {**overview, "id": "relationships",
                  "text": {**overview["text"], "clipped": 1, "covered": 0, "splitWords": 0}}
    original = source()
    book = {"pages": [
        {"id": "overview", "metadata": {"publicationIndex": {
            "frame": {}, "edges": [{"id": 1, "page": "relationships"}]}}},
        {"id": "details"}, {"id": "relationships"}, original,
    ]}
    current = {"pages": [overview, details, connectors]}
    requests = []

    def kernel(request, *_):
        requests.append(request)
        return {"changedIds": []}

    monkeypatch.setattr("diagramengine.source_delivery._kernel", kernel)
    for objective, page, kind in (("briefing", "overview", "opening-clearance"),
                                  ("trace", "relationships", "typography"),
                                  ("balanced", "details", "typography")):
        report = []
        renderer = SimpleNamespace(deadline=monotonic() + 5)
        assert _refine(renderer, book, current, original, set(), 1, "node", report,
                       objective=objective) == (book, current)
        assert (report[0]["page"], report[0]["kind"]) == (page, kind)

    assert requests[0]["measurements"] == {"captions": [plate], "splitNodes": ["section-a"]}
    assert requests[1]["page"]["id"] == "relationships"


def test_flow_places_native_relationships_forward_and_refuses_cycles():
    upper = de.Port("receives", label="Input", side="left", direction="input")
    nodes = [de.Node(id, label, ports=[upper] if id == "merge" else [])
             for id, label in ((1, "Intake"), ("1", "Distribute"), ("a", "Normalize"),
                               ("b", "Cross-check"), ("merge", "Reconcile"), ("out", "Publish"))]
    edges = [de.Edge(id, origin, target, EdgeParams=de.EdgeParams(
        target_port="receives" if target == "merge" else None))
        for id, origin, target in ((1, 1, "1"), ("1", "1", "a"), ("b", "1", "b"),
                                   ("merge-a", "a", "merge"), ("merge-b", "b", "merge"),
                                   ("finish", "merge", "out"))]
    original = de.Diagram(nodes, edges, id="ordered-review", metadata={"zero": -0.0})
    ordinary = de.ComposePublication(original)
    request = dict(operation="composeSourceArchitecture", document=original, plan=None,
                   previous=ordinary, frame=ordinary["pages"][0]["metadata"]["publicationIndex"]["frame"],
                   architecture=dict(kind="dependency-flow", variant="columns", version=1))
    ordered = de.Open(de._kernel(request))
    measured = _validate_book(ordered, original)
    assert len(ordered["pages"]) == 2
    assert measured["directedRelationships"] == measured["forwardOverviewRelationships"] == 6
    assert measured["exactAppendix"] and measured["editableRelationships"] == 6
    assert math.copysign(1.0, ordered["pages"][-1]["metadata"]["zero"]) == -1
    assert ordered == de._kernel(request)
    cyclic = de.Diagram(nodes, [*edges, de.Edge("cycle", "out", 1)], id=original["id"])
    with pytest.raises(ValueError, match="no directed cycles"):
        de._kernel({**request, "document": cyclic})


def test_flow_compacts_plain_cards_within_a_labelled_branch():
    links = [("collect", "analyze", ""), ("analyze", "check_integrity", ""),
             ("check_integrity", "save", "Checks passed"), ("save", "report", ""),
             ("check_integrity", "describe_integrity", "Review required"),
             ("describe_integrity", "notify", ""), ("notify", "report", "")]
    ids = dict.fromkeys(id for start, end, _ in links for id in (start, end))
    nodes = [de.Node(id, id, NodeParams=de.NodeParams(width=172, height=86)) for id in ids]
    edges = [de.Edge(i, start, end, label) for i, (start, end, label) in enumerate(links)]
    source = de.Diagram(nodes, edges, id="branch-review")
    book = de.ComposePublication(source)
    result = de.Open(de._kernel(dict(operation="composeSourceArchitecture", document=source, plan=None,
        previous=book, frame=book["pages"][0]["metadata"]["publicationIndex"]["frame"],
        architecture=dict(kind="dependency-flow", variant="columns", version=1))))
    assert result["pages"][-1] == source
    overview = result["pages"][0]
    placed = {node["id"]: node["NodeParams"] for node in overview["nodes"]}
    assert placed["collect"]["width"] < 172
    assert placed["collect"]["height"] < 86
    assert {edge["id"]: (edge["source"], edge["target"], edge["label"]) for edge in overview["edges"]} == {
        edge["id"]: (edge["source"], edge["target"], edge["label"]) for edge in source["edges"]
    }
    assert _validate_book(result, source)["forwardOverviewRelationships"] == len(edges)


def test_flow_objective_keeps_the_quality_gate_and_preserves_direction():
    baseline = {"id": "whole", "summary": measurements()}
    baseline["summary"]["structural"].update(directedRelationships=7, forwardOverviewRelationships=4)
    candidate = deepcopy(baseline)
    candidate["summary"]["structural"]["forwardOverviewRelationships"] = 7
    decision = _admission(candidate, baseline, baseline, objective="flow")
    assert decision["accepted"]
    assert decision["objectiveComparison"]["deltas"]["forwardOverviewRelationships"] == 3
    assert not _admission(baseline, candidate, candidate, objective="flow")["accepted"]
    candidate["summary"]["text"]["covered"] = 1
    assert not _admission(candidate, baseline, baseline, objective="flow")["accepted"]


def test_structural_diagnosis_distinguishes_crowded_pages_from_a_local_caption():
    page = {"edges": [{"source": 1, "target": str(i)} for i in range(12)]}
    book = {"pages": [page, {}]}
    row = {"id": "detail", "kind": "relationships",
           "text": {"labels": 24, "captionRouteConflicts": 8, "covered": 0, "small": 0},
           "renderedRoutes": {"strokedPaths": 12, "crowdedChannelPairCount": 28, "crossingPairCount": 0}}
    summary = measurements()
    summary["structural"]["longestLinkPath"] = 1
    record = {"pages": [row], "summary": summary}
    diagnosis = _design_diagnosis(book, record)
    assert diagnosis["class"] == "structural"
    assert diagnosis["pages"][0]["maximumDegree"] == 12
    assert len(diagnosis["pages"][0]["reasons"]) == 2

    row["text"]["captionRouteConflicts"] = 1
    row["renderedRoutes"]["crowdedChannelPairCount"] = 0
    summary["text"]["captionRouteConflicts"] = 1
    assert _design_diagnosis(book, record) == {"class": "local", "pages": [], "organization": []}


def test_native_dependency_atlas_keeps_exact_attachments_and_refreshes():
    original = de.Diagram(
        [de.Node(1, "Source", ports=[de.Port("out", side="right", direction="output")]),
         *[de.Node(str(i), f"Dependency {i}", metadata={"module": f"pkg.example/component-{i}"},
                   ports=[de.Port("in", side="left", direction="input")]) for i in range(12)]],
        [de.Edge(i, 1, str(i), label=f"2.{i}.0", EdgeParams=de.EdgeParams(source_port="out", target_port="in"),
                 metadata={"relationship": "require",
                           "declarations": [{"directive": "require", "indirect": bool(i % 2)}],
                           "zero": -0.0}) for i in range(12)],
        id="dependency-atlas-acceptance",
    )
    verdict = de._kernel({"operation": "sourceRedesignPlans", "document": original}, "node", 30)
    plan = next(item["plan"] for item in verdict["candidates"] if item["strategy"] == "dependency-role")
    frame = {"width": 1440, "height": 900, "minimum_label": 16, "max_pages": 160}
    architecture = {"version": 1, "kind": "dependency-atlas", "variant": "lanes"}
    book = de.Open(de._kernel({"operation": "composeSourceArchitecture", "document": original,
                              "plan": plan, "frame": frame, "previous": None,
                              "architecture": architecture}, "node", 30))
    assert _validate_book(book, original)["editableRelationships"] == 12
    assert any(edge["EdgeParams"]["waypoints"] for page in book["pages"][:-1] for edge in page["edges"])
    overview = book["pages"][0]
    assert overview["metadata"]["dependencyLaneVariant"] == "lanes"
    assert len(overview["edges"]) == 2
    assert all(edge["label"] == "6 links" and edge["EdgeParams"]["waypoints"] for edge in overview["edges"])
    refresh = de.RefreshPublication(book, original)
    assert refresh["status"] == "ready"
    index = refresh["publication"]["pages"][0]["metadata"]["publicationIndex"]
    assert index["sourceArchitecture"] == architecture
    assert len(index["reusedPages"]) == len(book["pages"]) - 1
    painted = deepcopy(book)
    page_number = next(i for i, page in enumerate(painted["pages"][:-1])
                       if {"2", "4"}.issubset({node["id"] for node in page["nodes"]}))
    page = painted["pages"][page_number]
    node = next(item for item in page["nodes"] if item["id"] == "4")
    style = de.NodeStyleParams(**{**node["NodeStyleParams"], "fill": "#8193aa"})
    painted["pages"][page_number] = de.Update(page, "4", NodeStyleParams=style)
    before_node = next(item for item in original["nodes"] if item["id"] == "2")
    updated = de.Update(original, "2", metadata={**before_node["metadata"], "extra": "reviewed provenance"})
    refresh = de.RefreshPublication(painted, updated)
    book_with_update = refresh["publication"]
    updated_page = next(item for item in book_with_update["pages"] if item["id"] == page["id"])
    assert next(item for item in updated_page["nodes"] if item["id"] == "4")["NodeStyleParams"]["fill"] == "#8193aa"
    assert updated_page["metadata"]["dependencyLaneVariant"] == "lanes"
    assert _validate_book(book_with_update, updated)["editableRelationships"] == 12
    changed = de.Update(original, edges=[de.Edge(99, "0", "1", label="Peer dependency")])
    refresh = de.RefreshPublication(book, changed)
    published = refresh["publication"]
    assert _validate_book(published, changed)["editableRelationships"] == 13
    index = published["pages"][0]["metadata"]["publicationIndex"]
    assert index["architectureReview"]["status"] == "needs-review"
    assert book["pages"][0]["metadata"]["publicationIndex"]["sourceArchitecture"] == architecture


def test_dependency_atlas_balances_sparse_final_sheets_without_upgrading_a_reviewed_book():
    original = de.Diagram(
        [de.Node("source", "Dependency hub"), *[de.Node(str(i), f"Module {i}") for i in range(15)]],
        [de.Edge(i, "source", str(i), label=f"2.{i}.0") for i in range(15)],
        id="balanced-atlas",
    )

    def compose(version):
        return de.Open(de._kernel({"operation": "composeSourceArchitecture", "document": original,
                                  "plan": None, "previous": None,
                                  "frame": {"width": 1440, "height": 900, "minimum_label": 16, "max_pages": 40},
                                  "architecture": {"version": version, "kind": "dependency-atlas",
                                                   "variant": "columns"}}, "node", 30))

    for version, expected in ((1, [14, 1]), (2, [8, 7])):
        book = compose(version)
        assert _validate_book(book, original)["editableRelationships"] == 15
        sheets = [page for page in book["pages"][:-1]
                  if page["metadata"]["publication"]["kind"] == "relationships"]
        assert [len(page["edges"]) for page in sheets] == expected
        refreshed = de.RefreshPublication(book, original)["publication"]
        index = refreshed["pages"][0]["metadata"]["publicationIndex"]
        assert index["sourceArchitecture"]["version"] == version
        assert index["reusedPages"] == [page["id"] for page in book["pages"][:-1]]


def test_direct_atlas_shortens_native_paths_and_keeps_editable_relationships_on_refresh(tmp_path):
    hub = de.Node(1, "Project dependencies", ports=[de.Port("out", side="right", direction="output")])
    ids = ["1", *range(2, 23)]
    original = de.Diagram(
        [hub, *[de.Node(value, f"Library {value}", ports=[de.Port("in", side="left", direction="input")])
                for value in ids]],
        [de.Edge(value, 1, value, label="2.1.0", EdgeParams=de.EdgeParams(source_port="out", target_port="in"),
                 metadata={"signed": -0.0}) for value in ids], id="direct-dependencies",
    )

    def compose(variant):
        return de.Open(de._kernel({"operation": "composeSourceArchitecture", "document": original,
                                  "plan": None, "previous": None,
                                  "frame": {"width": 1440, "height": 900, "minimum_label": 16, "max_pages": 40},
                                  "architecture": {"version": 2, "kind": "dependency-atlas",
                                                   "variant": variant}}, "node", 30))

    plain, direct = compose("lanes"), compose("direct")
    assert _validate_book(plain, original)["meanRelationshipLinkSteps"] == 2
    evidence = _validate_book(direct, original)
    assert evidence["relationshipsWithinOneLink"] == len(ids)
    assert evidence["meanRelationshipLinkSteps"] == 1
    plain_links = plain["pages"][0]["metadata"]["publicationIndex"]["edges"]
    direct_links = direct["pages"][0]["metadata"]["publicationIndex"]["edges"]
    assert plain_links == direct_links
    assert len(plain["pages"]) == len(direct["pages"]) + 1
    path = tmp_path / "dependencies.diagram.json"
    de.Save(direct, path)
    reopened = de.Open(path)
    refreshed = de.RefreshPublication(reopened, original)["publication"]
    assert (_validate_book(refreshed, original))["relationshipsWithinOneLink"] == len(ids)
    assert refreshed["pages"][0]["metadata"]["publicationIndex"]["reusedPages"] == [
        page["id"] for page in direct["pages"][:-1]]


def test_multi_hub_dependency_catalog_keeps_exact_index_and_reuses_pages():
    sources = [1, "1", *[f"service-{i}" for i in range(11)]]
    hubs = ["storage", "queue"]
    original = de.Diagram(
        [*[de.Node(node, str(node)) for node in sources + hubs], de.Node("isolated", "Isolated service")],
        [de.Edge(f"dependency-{i}-{j}", node, hub, label="healthy" if i % 2 else "",
                 metadata={"exact": -0.0, "occurrence": [i, j]})
         for j, hub in enumerate(hubs) for i, node in enumerate(sources)],
        id="multihub-declarations",
    )
    frame = {"width": 1440, "height": 900, "minimum_label": 16, "max_pages": 160}
    architecture = {"version": 1, "kind": "dependency-catalog", "variant": "columns"}
    book = de.Open(de._kernel({"operation": "composeSourceArchitecture", "document": original,
                              "plan": None, "frame": frame, "previous": None,
                              "architecture": architecture}, "node", 30))
    coverage = _validate_book(book, original)
    assert coverage["editableRelationships"] == 26
    assert coverage["typedEntities"] == 16
    assert coverage["longestLinkPath"] == 1
    assert book["pages"][0]["metadata"]["publicationRole"] == "dependency-directory"
    profiles = [node["metadata"] for node in book["pages"][0]["nodes"] if "source_entities" in node["metadata"]]
    assert sorted(len(profile["source_entities"]) for profile in profiles) == [6, 7]
    assert {edge for profile in profiles for edge in profile["source_connections"]} == {
        edge["id"] for edge in original["edges"]}
    relationship_pages = [page for page in book["pages"] if page["metadata"].get("dependencyLaneVariant")]
    assert len(relationship_pages) == 2
    assert all(page["metadata"]["dependencyLaneVariant"] == "catalog-columns" for page in relationship_pages)
    assert all(edge["EdgeParams"]["waypoints"] for page in relationship_pages for edge in page["edges"])
    revised = de.Update(original, "isolated", label="Still isolated")
    refresh = de.RefreshPublication(book, revised)["publication"]
    assert _validate_book(refresh, revised)["editableRelationships"] == 26
    reused = refresh["pages"][0]["metadata"]["publicationIndex"]["reusedPages"]
    assert all(page["id"] in reused for page in relationship_pages)


def test_bounded_relationship_sheets_preserve_authored_hierarchy_and_coverage():
    consumers = [f"consumer-{i}" for i in range(12)]
    services = [f"service-{i}" for i in range(9)]
    group = de.NodeParams(shape="group")
    original = de.Diagram(
        [de.Node("client-side", "Consumers", group), de.Node("service-side", "Providers", group),
         *[de.Node(node, node, de.NodeParams(parent="client-side")) for node in consumers],
         *[de.Node(node, node, de.NodeParams(parent="service-side")) for node in services]],
        [de.Edge(f"edge-{i}-{j}", node, services[(i+j) % len(services)], label="required")
         for i, node in enumerate(consumers) for j in range(3)],
        id="authored-dependency-views",
    )
    baseline = de.ComposePublication(original)
    frame = baseline["pages"][0]["metadata"]["publicationIndex"]["frame"]
    book = de.Open(de._kernel({"operation": "composeSourceArchitecture", "document": original,
                              "plan": None, "frame": frame, "previous": baseline,
                              "architecture": {"version": 1, "kind": "relationship-sheets", "variant": "lanes"}},
                             "node", 30))
    assert _validate_book(book, original)["editableRelationships"] == 36
    def sheet_sizes(value):
        return [len(page["edges"]) for page in value["pages"][:-1]
                if page["metadata"]["publication"]["kind"] == "relationships"]
    assert max(sheet_sizes(baseline)) > 16
    assert max(sheet_sizes(book)) == 16
    before = {page["id"]: (page["nodes"], page["edges"]) for page in baseline["pages"][:-1]}
    assert all((page["nodes"], page["edges"]) == before[page["id"]] for page in book["pages"][:-1]
               if page["metadata"]["publication"]["kind"] != "relationships")


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_source_delivery_measures_whole_book_and_receipts(tmp_path):
    original = source()
    target = tmp_path / "review"
    result = SelectSourcePublication(original, SourceDeliveryParams=SourceDeliveryParams(
        max_candidates=3, refinement_passes=0, max_review_pages=24), evidence=target)
    publication, review = result["publication"], result["review"]
    assert review == json.loads((target / "review.json").read_text(encoding="utf-8"))
    selected = next(item for item in review["candidates"] if item["id"] == review["selected"])
    assert [row["id"] for row in selected["pages"]] == [page["id"] for page in publication["pages"][:-1]]
    assert selected["summary"]["structural"]["allDerivedPagesReachable"]
    assert selected["summary"]["structural"]["typedEntities"] == 3
    assert review["uniquePageMeasurements"] <= 24
    assert (target / selected["evidence"]["overview"]["png"]).read_bytes().startswith(b"\x89PNG")
    assert math.copysign(1, publication["pages"][-1]["nodes"][0]["metadata"]["zero"]) == -1
    assert publication["pages"][-1]["nodes"][0]["metadata"]["ulp"] == math.nextafter(1.0, 2.0)
    assert {type(node["id"]) for node in publication["pages"][-1]["nodes"]} == {int, str}

