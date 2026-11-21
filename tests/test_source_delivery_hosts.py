"""Verify the public delivery adapters and their native file boundaries."""

import asyncio
from importlib.util import find_spec
import json
import math
import os
import subprocess
import sys

import pytest

import diagramengine as de
from diagramengine.__main__ import main
from diagramengine._source_delivery_bridge import _delivery_paths, _frame, _save_selected_publication
from diagramengine.multiscale import _publication_frame


def _source():
    return de.Diagram(
        [de.Node(1, "Input", metadata={"exact": -0.0}), de.Node("1", "Output")],
        [de.Edge("staging", 1, "1")], id="delivery-host-test", title="Delivery host test",
    )


def _assert_original(path):
    original = de.Open(path)["pages"][-1]
    assert original == _source()
    assert math.copysign(1, original["nodes"][0]["metadata"]["exact"]) == -1
    assert original["edges"][0]["source"] == 1
    assert original["edges"][0]["target"] == "1"


def test_delivery_bridge_preserves_named_editorial_and_native_output(tmp_path):
    settings = de.PublicationParams(width=1200, editorial=de.PublicationEditorialParams(
        placement="rail", context="Original evidence", heading_style=de.NodeStyleParams(font_size=24),
    ))
    frame = _publication_frame(settings)
    assert _publication_frame(_frame(frame)) == frame
    book = de.DiagramDocument([_source()])
    output = tmp_path / "reviewed.diagram.json"
    _save_selected_publication(output, book)
    _assert_original(output)
    original = output.read_bytes()
    with pytest.raises(ValueError, match="already exists"):
        _save_selected_publication(output, de.DiagramDocument([_source()], title="Other book"))
    assert output.read_bytes() == original
    assert list(tmp_path.iterdir()) == [output]


def test_delivery_cli_refuses_an_existing_book_before_rendering(tmp_path, monkeypatch, capsys):
    de.Save(_source(), tmp_path / "input.json")
    book = tmp_path / "reviewed.json"
    book.write_text("approved", encoding="utf-8")
    monkeypatch.setattr(sys, "argv", [
        "diagramengine", "--workspace", str(tmp_path), "select-source-publication",
        "input.json", "reviewed.json", "--evidence", "unwritten",
    ])
    with pytest.raises(SystemExit) as exit_info:
        main()
    assert exit_info.value.code == 1
    assert "publication output already exists" in capsys.readouterr().err
    assert book.read_text(encoding="utf-8") == "approved"
    assert not (tmp_path / "unwritten").exists()


def test_delivery_file_pair_refuses_existing_review_and_rolls_back_lost_book_race(tmp_path, monkeypatch):
    book = tmp_path / "book.json"
    review = tmp_path / "review.json"
    review.write_text("earlier report", encoding="utf-8")
    with pytest.raises(ValueError, match="new review file"):
        _delivery_paths(book, review)
    with pytest.raises(ValueError, match="separate"):
        _delivery_paths(book, book)
    assert review.read_text("utf-8") == "earlier report"
    review.unlink()

    link = os.link

    def competing_link(source, destination):
        if destination == book:
            book.write_text("another writer's book", encoding="utf-8")
        link(source, destination)

    monkeypatch.setattr(os, "link", competing_link)
    with pytest.raises(ValueError, match="publication output already exists"):
        _save_selected_publication(book, de.DiagramDocument([_source()]), review_path=review,
                                   review={"format": "test review"})
    assert book.read_text("utf-8") == "another writer's book"
    assert list(tmp_path.iterdir()) == [book]


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for browser verification")
def test_delivery_cli_emits_actual_rendered_review_and_saves_native_book(tmp_path):
    de.Save(_source(), tmp_path / "input.json")
    result = subprocess.run(
        [sys.executable, "-m", "diagramengine", "--workspace", str(tmp_path),
         "select-source-publication", "input.json", "reviewed.json", "--evidence", "review",
         "--max-candidates", "1", "--refinement-passes", "0", "--max-review-pages", "20",
         "--redesign-trials", "0", "--objective", "briefing", "--review-output", "receipt.json"],
        capture_output=True, text=True, check=True, timeout=45,
    )
    receipt = json.loads(result.stdout)
    assert receipt["pages"] >= 2
    assert receipt["review"]["format"] == "DiagramEngineSourceDeliveryReview"
    assert receipt["review"]["selected"]
    assert receipt["review"]["objective"] == "briefing"
    assert receipt["reviewOutput"] == "receipt.json"
    full = json.loads((tmp_path / "receipt.json").read_text("utf-8"))
    assert full == json.loads((tmp_path / "review" / "review.json").read_text("utf-8"))
    assert any("pages" in candidate for candidate in full["candidates"])
    assert all("pages" not in candidate for candidate in receipt["review"]["candidates"])
    _assert_original(tmp_path / "reviewed.json")


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for browser verification")
def test_delivery_mcp_discovers_quality_limits_and_saves_native_book(tmp_path):
    mcp = pytest.importorskip("mcp")
    from mcp.client.stdio import stdio_client

    de.Save(_source(), tmp_path / "input.json")

    async def check():
        params = mcp.StdioServerParameters(
            command=sys.executable, args=["-m", "diagramengine", "--workspace", str(tmp_path), "mcp"],
            env=dict(os.environ),
        )
        async with mcp.Client(stdio_client(params, errlog=sys.stderr), read_timeout_seconds=45) as client:
            tools = {tool.name: tool for tool in (await client.list_tools()).tools}
            schema = json.dumps(tools["diagram_select_source_publication"].input_schema)
            assert all(name in schema for name in ("max_review_pages", "refinement_passes", "redesign_trials", "review_output",
                                                    "objective", "briefing", "trace"))
            result = await client.call_tool("diagram_select_source_publication", {
                "document": "input.json", "output": "reviewed.json", "review_output": "receipt.json",
                "options": {"max_candidates": 1, "refinement_passes": 0, "max_review_pages": 20,
                            "redesign_trials": 0, "objective": "trace"},
            })
            assert not result.is_error, result.content
            assert result.structured_content["review"]["format"] == "DiagramEngineSourceDeliveryReview"
            assert result.structured_content["reviewOutput"] == "receipt.json"
            assert result.structured_content["review"]["objective"] == "trace"
            assert result.structured_content["review"]["selectedMetrics"]["structural"]["editableRelationships"] == 1
            assert "publication" not in result.structured_content

    asyncio.run(check())
    _assert_original(tmp_path / "reviewed.json")
