"""Reopen a bound multiple-conflict publication review through MCP."""

import asyncio
import json
import os
import sys

import pytest

import diagramengine as de


def test_mcp_round_trips_conflict_report_and_choice_file(tmp_path):
    mcp = pytest.importorskip("mcp")
    from mcp.client.stdio import stdio_client

    base = de.Diagram([de.Node(1, "First"), de.Node("1", "Second")], id="review")
    previous = de.ComposePublication(base)
    incoming = de.Update(de.Update(base, 1, label="Incoming first"), "1", label="Incoming second")
    reviewed = de.Update(de.Update(base, 1, label="Reviewed first"), "1", label="Reviewed second")
    for filename, diagram in (("prior.json", previous), ("incoming.json", incoming), ("reviewed.json", reviewed)):
        de.Save(diagram, tmp_path / filename)
    arguments = {"previous": "prior.json", "incoming": "incoming.json", "reviewed": "reviewed.json"}

    async def check():
        parameters = mcp.StdioServerParameters(
            command=sys.executable, args=["-m", "diagramengine", "--workspace", str(tmp_path), "mcp"],
            env=dict(os.environ),
        )
        async with mcp.Client(stdio_client(parameters, errlog=sys.stderr), read_timeout_seconds=30) as client:
            result = await client.call_tool("diagram_refresh_publication", arguments)
            assert not result.is_error, result.content
            proposal = result.structured_content
            assert proposal["status"] == "conflict"
            first, second = proposal["conflicts"]
            exported = await client.call_tool("diagram_export_publication_review", {
                "previous": arguments["previous"], "proposal": proposal, "path": "review.html",
            })
            assert not exported.is_error, exported.content
            html = (tmp_path / "review.html").read_text("utf-8")
            assert "Reviewed first" in html and "Incoming second" in html
            choices = {"format": "DiagramEnginePublicationChoices", "version": 1, "inputs": proposal["choiceInputs"],
                       "decisions": [{"choice": "visual", "conflict": first}, {"choice": "source", "conflict": second}]}
            (tmp_path / "decisions.json").write_text(json.dumps(choices), "utf-8")
            accepted = await client.call_tool("diagram_refresh_publication", {**arguments, "decisions": "decisions.json"})
            assert not accepted.is_error, accepted.content
            edition = accepted.structured_content
            assert edition["status"] == "ready"
            final_review = await client.call_tool("diagram_export_publication_review", {
                "previous": arguments["previous"], "proposal": edition, "path": "accepted.html",
            })
            assert not final_review.is_error, final_review.content
            assert [node["label"] for node in edition["publication"]["pages"][-1]["nodes"]] == [
                "Reviewed first", "Incoming second"
            ]
    asyncio.run(check())
