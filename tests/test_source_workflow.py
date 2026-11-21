"""Exercise file-first source publication and revision handoff through installed hosts."""

import asyncio
from hashlib import sha256
from importlib.util import find_spec
import json
import os
import runpy
import subprocess
import sys
from xml.etree import ElementTree
from zipfile import ZipFile

import pytest

import diagramengine as de
from diagramengine.source_workflow import _provenance, _read_source


def _manifest(path, version):
    path.write_text(json.dumps({"services": {
        "frontend": {"image": f"example/frontend:{version}", "depends_on": ["db"]},
        "db": {"image": "postgres:17"},
    }}), encoding="utf-8")


def test_publish_preflights_existing_directory_and_explicit_scope(tmp_path):
    source = tmp_path / "compose.json"
    _manifest(source, "1")
    approved = tmp_path / "approved"
    approved.mkdir()
    (approved / "review.json").write_bytes(b"first review")
    with pytest.raises(ValueError, match="new delivery directory"):
        de.PublishSource(source, approved, node="unavailable")
    assert (approved / "review.json").read_bytes() == b"first review"
    with pytest.raises(ValueError, match="Choose OpenAPI operation IDs"):
        de.PublishSource(source, tmp_path / "invalid", source_kind="openapi", node="unavailable")
    with pytest.raises(ValueError, match="reviewed source diagram requires"):
        de.PublishSource(source, tmp_path / "invalid", reviewed=source, node="unavailable")
    assert sorted(item.name for item in tmp_path.iterdir()) == ["approved", "compose.json"]


def test_refresh_binds_the_complete_conflict_list(tmp_path):
    base, source, reviewed = _conflicting_files(tmp_path)
    pending = de.RefreshPublication(base, source, reviewed=reviewed)
    assert pending["publication"] is None
    assert len(pending["conflicts"]) == 2
    pending["conflicts"].reverse()
    with pytest.raises(ValueError, match="receipt does not match"):
        de.ExportPublicationReview(base, pending, tmp_path / "tampered.html")
    assert not (tmp_path / "tampered.html").exists()


def test_refresh_refuses_more_than_32_choices_without_delivering_a_book(tmp_path):
    fields = [f"field{i}" for i in range(33)]
    draft = de.Diagram([de.Node("x", "One node")], metadata=dict.fromkeys(fields, 0), id="review-limit")
    incoming = de.Update(draft, metadata=dict.fromkeys(fields, 1))
    reviewed = de.Update(draft, metadata=dict.fromkeys(fields, 2))
    previous, current, edited = (tmp_path / f"{name}.diagram.json" for name in ("base", "incoming", "reviewed"))
    for path, value in ((previous, de.ComposePublication(draft)), (current, incoming), (edited, reviewed)):
        de.Save(value, path)
    result = de.PublishSource(current, tmp_path / "refused", previous=previous, reviewed=edited)
    assert result["conflict"]["reason"] == "decision_limit"
    assert result["conflict"]["choices"] == []
    assert result["status"] == "conflict"
    assert not (tmp_path / "refused" / "publication.diagram.json").exists()


def test_refresh_keeps_the_first_review_path_when_provisional_merge_is_invalid():
    draft = de.Diagram([de.Node("a", "A"), de.Node("b", "B"), de.Node("c", "C")], id="review-structure")
    reviewed = de.Update(de.Update(draft, "a", label="Reviewed A"), "b", label="Reviewed B")
    reviewed = de.Update(reviewed, edges=[de.Edge("new", "a", "c")])
    incoming = de.Update(de.Update(draft, "a", label="Incoming A"), "b", label="Incoming B")
    incoming = de.Update(incoming, remove_nodes=["c"])
    book = de.ComposePublication(draft)
    proposal = de.RefreshPublication(book, incoming, reviewed=reviewed)
    assert proposal["status"] == "conflict" and proposal["publication"] is None
    assert proposal["conflict"]["operation"]["id"] == "a"
    assert "conflicts" not in proposal
    decisions = [{"conflict": proposal["conflict"], "choice": "visual"}]
    proposal = de.RefreshPublication(book, incoming, reviewed=reviewed, decisions=decisions)
    decisions.append({"conflict": proposal["conflict"], "choice": "source"})
    blocked = de.RefreshPublication(book, incoming, reviewed=reviewed, decisions=decisions)
    assert blocked["conflict"]["reason"] == "invalid_combination"
    assert blocked["publication"] is None


def test_go_receipt_uses_the_digest_from_the_parsed_input(tmp_path):
    source = tmp_path / "go.mod"
    source.write_bytes(b"module example.org/fixture\n\ngo 1.23\n\nrequire example.org/dependency v1.2.3\n")
    kind, native = _read_source(source, "auto", None)
    assert _provenance(native, kind) == {
        "kind": "go-source", "sha256": sha256(source.read_bytes()).hexdigest(), "sourceFiles": 1, "authority": "parsed",
    }


def test_native_provenance_is_bounded_and_remains_supplied():
    forged = {"metadata": {"source": {"kind": [], "format": "native-author",
                                     "sha256": {"nested": "not a digest"}}}}
    assert _provenance(forged, "native") == {"kind": "native-author", "sha256": None, "authority": "supplied"}
    forged = {"metadata": {"go_source": {"source_sha256": {"go.mod": "a" * 64}, "input": []}}}
    assert _provenance(forged, "native") == {"kind": "native", "sha256": None, "authority": "supplied"}


def _conflicting_files(workspace):
    original = de.Diagram(
        [de.Node(1, "Input"), de.Node("1", "Output")], [de.Edge("flow", 1, "1")],
        id="refresh-conflicts", title="Review multiple changes",
    )
    local = de.Update(de.Update(original, 1, label="Reviewed input"), "1", label="Reviewed output")
    incoming = de.Update(de.Update(original, 1, label="Source input"), "1", label="Source output")
    base = workspace / "prior.diagram.json"
    current = workspace / "incoming.diagram.json"
    review = workspace / "edited.diagram.json"
    for path, value in ((base, de.ComposePublication(original)), (current, incoming), (review, local)):
        de.Save(value, path)
    return base, current, review


def test_conflicted_cli_delivers_all_choices_and_can_resume_partial_review(tmp_path):
    base, source, reviewed = _conflicting_files(tmp_path)
    prior = base.read_bytes()
    cmd = [sys.executable, "-m", "diagramengine", "--workspace", str(tmp_path), "publish-source",
           source.name, "first", "--previous", base.name, "--reviewed", reviewed.name,
           "--powerpoint", "--code", "--evidence"]
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
    assert result.returncode == 2, result.stderr
    receipt = json.loads(result.stdout)
    assert receipt["status"] == "conflict"
    assert receipt["conflict"]["count"] == 2
    assert len(json.dumps(receipt)) < 1600
    assert (tmp_path / "first" / "review.html").is_file()
    assert set(p.name for p in (tmp_path / "first").iterdir()) == {
        "incoming.diagram.json", "review.json", "review.html", "use-incoming.json",
        "keep-reviewed.json", "delivery.json",
    }
    assert de.Open(tmp_path / "first" / "incoming.diagram.json") == de.Open(source)
    decision = json.loads((tmp_path / "first" / "keep-reviewed.json").read_text("utf-8"))
    assert [row["conflict"]["operation"]["id"] for row in decision["decisions"]] == [1, "1"]
    assert all(row["choice"] == "visual" for row in decision["decisions"])
    next_dir = tmp_path / "second"
    decision["decisions"] = decision["decisions"][:1]
    second = de.PublishSource(source, next_dir, previous=base, reviewed=reviewed, decisions=decision)
    assert second["status"] == "conflict"
    assert second["conflict"]["count"] == 1
    both = json.loads((next_dir / "use-incoming.json").read_text("utf-8"))
    assert both["inputs"] == decision["inputs"]
    assert both["decisions"][:1] == decision["decisions"]
    assert both["decisions"][0]["conflict"]["operation"]["id"] != both["decisions"][1]["conflict"]["operation"]["id"]
    assert base.read_bytes() == prior
    revised = tmp_path / "revised.diagram.json"
    de.Save(de.Update(de.Open(source), 1, label="Later input"), revised)
    with pytest.raises(ValueError, match="different source or review"):
        de.PublishSource(revised, tmp_path / "stale", previous=base, reviewed=reviewed, decisions=decision)
    assert not (tmp_path / "stale").exists()
    proposal = de.RefreshPublication(base, source, reviewed=reviewed, decisions=both["decisions"])
    assert proposal["status"] == "ready"
    original = proposal["publication"]["pages"][-1]
    assert original["edges"] == de.Open(source)["edges"]
    assert sum(node["label"].startswith("Reviewed") for node in original["nodes"]) == 1


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for browser verification")
def test_browser_download_replays_exact_conflict_and_reviewed_receipt(tmp_path):
    from playwright.sync_api import sync_playwright

    base, source, reviewed = _conflicting_files(tmp_path)
    out = tmp_path / "inspect"
    result = de.PublishSource(source, out, previous=base, reviewed=reviewed)
    assert result["status"] == "conflict"
    with sync_playwright() as playwright, playwright.chromium.launch(
            channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"], headless=True) as browser:
        page = browser.new_page()
        page.goto((out / "review.html").as_uri())
        panel = page.get_by_role("region", name="Publication review")
        assert panel.get_by_role("heading", name="2 conflicts").is_visible()
        button = panel.get_by_role("button", name="Download decisions")
        assert button.is_disabled()
        panel.get_by_role("combobox", name="Choice 1 for Input · label").select_option("visual")
        panel.get_by_text("Output · label", exact=True).click()
        panel.get_by_role("combobox", name="Choice 2 for Output · label").select_option("source")
        with page.expect_download(timeout=5000) as download:
            button.click()
        assert download.value.suggested_filename == "decisions.json"
        download.value.save_as(tmp_path / "choice.json")
    accepted = json.loads((tmp_path / "choice.json").read_text("utf-8"))
    all_reviewed = json.loads((out / "keep-reviewed.json").read_text("utf-8"))
    assert accepted["inputs"] == all_reviewed["inputs"]
    assert [entry["conflict"] for entry in accepted["decisions"]] == [
        entry["conflict"] for entry in all_reviewed["decisions"]
    ]
    assert [entry["choice"] for entry in accepted["decisions"]] == ["visual", "source"]
    delivery = de.PublishSource(source, tmp_path / "final", previous=base, reviewed=reviewed, decisions=accepted,
                                SourceDeliveryParams=de.SourceDeliveryParams(1, 0, 20, 0))
    assert delivery["status"] == "ready"
    assert delivery["refresh"]["reviewedChanges"] == 1


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for browser verification")
def test_vector_delivery_refuses_a_print_heading_that_would_add_pages(tmp_path):
    source = tmp_path / "source.diagram.json"
    diagram = de.Diagram([de.Node("input", "Input")], [],
                         title="A native title can be long. " * 420, id="oversized-print-heading")
    de.Save(diagram, source)
    output = tmp_path / "invalid-print"
    with pytest.raises(ValueError, match="Print heading leaves insufficient room"):
        de.PublishSource(source, output, vector=True, SourceDeliveryParams=de.SourceDeliveryParams(1, 0, 20, 0))
    assert not output.exists()


def _cli(tmp_path, *args, timeout=60):
    return subprocess.run([sys.executable, "-m", "diagramengine", "--workspace", str(tmp_path), *args],
                          capture_output=True, text=True, check=True, timeout=timeout)


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for browser verification")
def test_cli_to_mcp_reviewed_refresh_preserves_exact_source_and_native_exports(tmp_path):
    mcp = pytest.importorskip("mcp")
    from mcp.client.stdio import stdio_client

    source = tmp_path / "compose.json"
    _manifest(source, "1")
    options = ["--max-candidates", "1", "--refinement-passes", "0", "--redesign-trials", "0"]
    result = json.loads(_cli(tmp_path, "publish-source", source.name, "release",
                             "--powerpoint", "--code", "--evidence", "--vector", *options).stdout)
    assert len(json.dumps(result)) < 4000
    release = tmp_path / result["output"]
    book_path = release / result["artifacts"]["publication"]
    exact = de.ImportCompose(source)
    assert de.Open(book_path)["pages"][-1] == exact
    assert de.Open(release / "source.diagram.json") == exact
    assert de.Open(runpy.run_path(str(release / "publication.py"))["diagram"]) == de.Open(book_path)
    assert sha256(source.read_bytes()).hexdigest() == result["source"]["sha256"]
    assert result["review"]["selectedMetrics"]["structural"]["editableRelationships"] == 1
    assert "diagramengine" in (release / "publication.html").read_text("utf-8").lower()
    assert any((release / "rendered").glob("**/*.png"))
    manifest = release / result["artifacts"]["svg"]
    vectors = json.loads(manifest.read_text("utf-8"))
    pdf = release / result["artifacts"]["pdf"]
    assert sha256(pdf.read_bytes()).hexdigest() == vectors["pdfSha256"]
    assert pdf.read_bytes().startswith(b"%PDF")
    assert [entry["id"] for entry in vectors["pages"]] == [page["id"] for page in de.Open(book_path)["pages"]]
    links = []
    for entry in vectors["pages"]:
        svg = (manifest.parent / entry["file"]).read_bytes()
        assert sha256(svg).hexdigest() == entry["sha256"]
        links.extend(anchor.get("href") for anchor in ElementTree.fromstring(svg).iter("{http://www.w3.org/2000/svg}a"))
    assert all((manifest.parent / target).exists() for target in links)
    if find_spec("pypdf"):
        from pypdf import PdfReader
        printed = PdfReader(pdf)
        assert len(printed.pages) == len(vectors["pages"])
        assert any(annotation.get_object().get("/Dest")
                   for page in printed.pages for annotation in page.get("/Annots", []))
    with ZipFile(release / "publication.pptx") as pptx:
        assert any(b"<p:cxnSp>" in pptx.read(name) for name in pptx.namelist()
                   if name.startswith("ppt/slides/slide") and name.endswith(".xml"))

    reviewed = de.Update(exact, exact["nodes"][0]["id"], label="Reviewed label")
    de.Save(reviewed, tmp_path / "reviewed.diagram.json")
    _manifest(source, "2")

    async def check():
        params = mcp.StdioServerParameters(
            command=sys.executable, args=["-m", "diagramengine", "--workspace", str(tmp_path), "mcp"],
            env=dict(os.environ),
        )
        async with mcp.Client(stdio_client(params, errlog=sys.stderr), read_timeout_seconds=50) as client:
            reply = await client.call_tool("diagram_publish_source", {
                "source": source.name, "output": "refresh", "previous": "release/publication.diagram.json",
                "reviewed": "reviewed.diagram.json",
                "options": {"max_candidates": 1, "refinement_passes": 0, "redesign_trials": 0},
            })
            assert not reply.is_error, reply.content
            captured = reply.structured_content
            assert len(json.dumps(captured)) < 5000
            assert captured["refresh"]["sourceChanges"] > 0
            assert captured["refresh"]["reviewedChanges"] > 0
            assert captured["review"]["selected"] == "retained-policy"
            assert captured["artifacts"]["refreshReview"] == "refresh-review.html"
            exported = await client.call_tool("diagram_export", {
                "document": "refresh/publication.diagram.json", "path": "reader.html", "format": "html", "mode": "reader",
            })
            assert not exported.is_error, exported.content
            program = await client.call_tool("diagram_code", {
                "document": "refresh/publication.diagram.json", "language": "r", "output": "fresh.R",
            })
            assert program.structured_content == {"language": "r", "output": "fresh.R"}
            native = tmp_path / "refresh" / "publication.diagram.json"
            original = native.read_bytes()
            for path, output_format in (("refresh/publication.diagram.json", "html"),
                                        ("refresh/publication.pptx", "pptx")):
                protected = await client.call_tool("diagram_export", {
                    "document": "refresh/publication.diagram.json", "path": path, "format": output_format,
                })
                assert protected.is_error
                assert native.read_bytes() == original
            assert not (tmp_path / "refresh" / "publication.pptx").exists()
            rejected = await client.call_tool("diagram_export", {
                "document": "../outside.diagram.json", "path": "escape.html", "format": "html",
            })
            assert rejected.is_error
            assert not (tmp_path / "escape.html").exists()

    asyncio.run(check())
    refreshed = de.Open(tmp_path / "refresh" / "source.diagram.json")
    assert refreshed["nodes"][0]["label"] == "Reviewed label"
    assert refreshed["metadata"]["source"]["sha256"] == sha256(source.read_bytes()).hexdigest()
    assert refreshed["edges"] == exact["edges"]
    full = json.loads((tmp_path / "refresh" / "review.json").read_text("utf-8"))
    assert full["refresh"]["reviewReceipt"]["version"] == 1
    assert (tmp_path / "fresh.R").read_text("utf-8").startswith("library(DiagramEngine)")

    from playwright.sync_api import sync_playwright

    with sync_playwright() as playwright, playwright.chromium.launch(
            channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"], headless=True) as browser:
        page = browser.new_page()
        page.goto((tmp_path / "refresh" / "refresh-review.html").as_uri())
        panel = page.get_by_role("region", name="Publication review")
        panel.get_by_text("Replayed review edits (1)", exact=True).click()
        panel.get_by_text("Content nodes Reviewed label /", exact=False).click()
        assert panel.get_by_text('"Reviewed label"', exact=True).is_visible()
        assert not panel.get_by_role("button", name="Previous changes").is_visible()
        panel.get_by_role("button", name="Locate", exact=False).click()
        selection = page.locator(".react-flow__node.selected")
        selection.get_by_text("Reviewed label", exact=True).wait_for()
        assert de.Open(book_path)["pages"][-1] == exact
        page.goto((tmp_path / "refresh" / "publication.html").as_uri())
        assert page.get_by_role("region", name="Publication review").count() == 0


def test_first_source_view_requires_measured_improvement_when_route_crowding_is_capped():
    from diagramengine._source_open import _TEXT_HARMS, _improves

    original = dict.fromkeys(_TEXT_HARMS, 0)
    original.update(labels=75, covered=5, captionRouteConflicts=36, small=75, minimum=3.9,
                    crossings=0, shared=0, crowded=200, crowdingComplete=False)
    improved = {**original, "covered": 0, "captionRouteConflicts": 0, "minimum": 5.1}
    assert _improves(original, improved)
    assert not _improves(original, {**original, "minimum": 5.1})
    assert not _improves(original, {**improved, "clipped": 1})
    assert not _improves(original, {**improved, "labels": 74})


def test_first_source_view_keeps_verified_candidate_if_later_render_fails(monkeypatch):
    from contextlib import nullcontext
    from diagramengine import _source_open as opening

    playwright = pytest.importorskip("playwright.sync_api")
    source = de.Diagram([de.Node("a", "First"), de.Node("b", "Second")])
    first, second = (dict(source, title=name) for name in ("Verified layout", "Unavailable layout"))
    original = dict.fromkeys(opening._TEXT_HARMS, 0)
    original.update(labels=2, covered=2, minimum=8, small=2,
                    crossings=0, shared=0, crowded=0, crowdingComplete=True)
    improved = {**original, "covered": 1, "minimum": 10}
    measured = iter((original, improved))
    drafts = iter((first, second))
    monkeypatch.setattr(opening, "ArrangeForFrame", lambda *_args, **_kw: next(drafts))
    monkeypatch.setattr(opening, "_browser", lambda *_args: nullcontext(None))
    monkeypatch.setattr(opening, "_layout_changes_allowed", lambda *_args, **_kw: True)
    monkeypatch.setattr(opening, "_checked", lambda report: report)

    def render(_browser, candidate, *_args, **_kw):
        if candidate["title"] == second["title"]:
            raise playwright.Error("Preview is no longer available")
        return next(measured)

    monkeypatch.setattr(opening, "_render", render)
    chosen, receipt = opening._compose(source, "chrome")
    assert chosen["title"] == first["title"]
    assert receipt["layout"] == "composed"
    assert receipt["after"] == improved
