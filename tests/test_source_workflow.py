"""Exercise file-first source publication and revision handoff through installed hosts."""

import asyncio
from hashlib import sha256
from importlib.util import find_spec
import json
import os
import runpy
import subprocess
import sys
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
                             "--powerpoint", "--code", "--evidence", *options).stdout)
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
