"""Exercise installed agent-assisted review, scenario and publication over MCP stdio."""

import asyncio
from copy import deepcopy
import json
import math
import os
from pathlib import Path
from runpy import run_path
import sys
import tempfile

import diagramengine as de
from mcp import Client, StdioServerParameters


async def verify(workspace):
    config = StdioServerParameters(command=sys.executable,
        args=["-m", "diagramengine", "--workspace", str(workspace), "mcp"],
        env=dict(os.environ))
    calls = []
    count = 0
    async with Client(config) as client:
        async def call(name, **arguments):
            result = await client.call_tool(name, arguments)
            assert not result.is_error, (name, result.content)
            calls.append(name)
            return result.structured_content

        catalog = {tool.name: tool.input_schema for tool in (await client.list_tools()).tools}
        for name in ("diagram_rename_port", "diagram_analyze_dependencies", "diagram_compare_revisions",
                     "diagram_reconcile_revisions", "diagram_restyle", "diagram_compose_publication",
                     "diagram_refresh_publication", "diagram_export_publication_review", "diagram_trace_bpmn"):
            assert catalog[name]["additionalProperties"] is False
        schema = catalog["diagram_restyle"]
        assert "typography" in schema["$defs"]["DesignParamsInput"]["properties"]
        assert "heading_family" in schema["$defs"]["TypographyParamsInput"]["properties"]

        original = de.Diagram([
            de.Node(1, "Sample store", ports=[de.Port("sample", "right", direction="output")],
                    metadata={"zero": -0.0, "ulp": math.nextafter(1.0, 2.0)}),
            de.Node("1", "Validate observations", ports=[de.Port("in", "left", direction="input")]),
        ], [de.Edge("channel", 1, "1", EdgeParams=de.EdgeParams(source_port="sample", target_port="in"))],
            id="ingestion", title="Observation intake")
        basis = deepcopy(original)
        renamed = await call("diagram_rename_port", document=original, node_id=1,
                             port_id="sample", new_id="prepared-sample")
        assert renamed == de.RenamePort(original, 1, "sample", "prepared-sample")
        reviewed = await call("diagram_restyle", document=renamed, design={
            "theme":{"mode":"executive"}, "typography":{"body_size":18, "heading_family":"Georgia"},
            "spacing":{"gap":37},
        }, preserve_nodes=[1])
        assert reviewed["nodes"][0] == renamed["nodes"][0]
        assert reviewed["nodes"][1]["NodeStyleParams"]["font_size"] == 18
        assert reviewed["LayoutParams"]["gap"] == 37
        incoming = de.Update(original, "1", label="Validate signed samples")
        proposed = await call("diagram_reconcile_revisions", base=original, reviewed=reviewed, incoming=incoming)
        assert proposed == de.ReconcileRevisions(original, reviewed, incoming)
        assert proposed["status"] == "ready"
        candidate = proposed["document"]
        assert candidate["nodes"][1]["label"] == "Validate signed samples"
        assert candidate["edges"][0]["EdgeParams"]["source_port"] == "prepared-sample"
        report = await call("diagram_compare_revisions", before=original, after=candidate)
        assert report["changes"] == de.CompareRevisions(original, candidate)
        conflict = await call("diagram_reconcile_revisions", base=original,
                              reviewed=de.Update(original, "1", label="Local review"), incoming=incoming)
        assert conflict["status"] == "conflict" and conflict["document"] is None
        result = await call("diagram_analyze_dependencies", document=candidate, edges=["channel"], targets=["1"],
                            structure=True)
        assert result == de.AnalyzeDependencies(candidate, ["channel"], ["1"], structure=True)
        book = await call("diagram_compose_publication", document=candidate, frame={"width":1200,"height":800})
        assert book == de.ComposePublication(candidate, de.PublicationParams(width=1200,height=800))
        incoming_store = de.Update(candidate, 1, label="Store")
        reviewed_style = de.Update(candidate, "1", NodeStyleParams=de.NodeStyleParams(fill="#E1EFF5"))
        proposal = await call("diagram_refresh_publication", previous=book,
                              incoming=incoming_store, reviewed=reviewed_style)
        assert proposal["status"] == "ready"
        await call("diagram_export_publication_review", previous=book, proposal=proposal, path="source-review.html")
        await call("diagram_save", document=proposal["publication"], path="reviewed.diagram.json")
        reopened = await call("diagram_open", path="reviewed.diagram.json")
        assert reopened == proposal["publication"]
        signed = reopened["pages"][-1]["nodes"][0]["metadata"]
        assert math.copysign(1,signed["zero"]) == -1 and signed["ulp"] == math.nextafter(1.0,2.0)
        updated_source = de.Update(incoming_store, 1, label="Prepared store")
        refreshed = await call("diagram_refresh_publication", previous=reopened, incoming=updated_source)
        expected = de.RefreshPublication(reopened, updated_source)
        assert refreshed == expected and refreshed["status"] == "ready"
        source_update, = refreshed["sourceChanges"]
        assert source_update["id"] == 1 and source_update["path"] == ["label"]
        refreshed_appendix = refreshed["publication"]["pages"][-1]
        assert refreshed_appendix["nodes"][0]["label"] == "Prepared store"
        assert refreshed_appendix["nodes"][1]["id"] == "1"
        assert refreshed_appendix["nodes"][1]["NodeStyleParams"]["fill"] == "#E1EFF5"
        next_source = de.Update(updated_source, "1", NodeStyleParams=de.NodeStyleParams(fill="#F8DDA9"))
        refusal = await call("diagram_refresh_publication", previous=refreshed["publication"], incoming=next_source)
        assert refusal["status"] == "conflict" and refusal["publication"] is None
        await call("diagram_export", document=reopened, path="reviewed.html", format="html", mode="reader")
        await call("diagram_export", document=reopened, path="reviewed.pptx", format="pptx")
        assert original == basis

        example = run_path(str(Path(__file__).resolve().parents[1]/"examples"/"infrastructure-cutover.py"))
        process = example["infrastructure_cutover"]()
        choices, durations = example["scenario"]("apply-route")
        trace = await call("diagram_trace_bpmn", document=process,
                           decisions=[{"gateway":"decision","flows":["apply-route"]}],
                           task_times=[{"task":timing.task,"milliseconds":timing.milliseconds} for timing in durations])
        assert trace == de.TraceBpmn(process, decisions=choices, task_times=durations)
        assert trace["elapsed_ms"] == 10000 and trace["status"] == "completed"

        for name,value in [
            ("diagram_restyle", {"document":original,"design":{"typography":{"body_size":"18"}}}),
            ("diagram_restyle", {"document":original,"design":{"spacing":{"between":18}}}),
            ("diagram_trace_bpmn", {"document":process,"decisions":[{"gateway":"decision","flows":["missing"]}]}),
            ("diagram_compose_publication", {"document":original,"frame":{"max_pages":1}}),
            ("diagram_export_publication_review", {
                "previous": book, "proposal": {**proposal, "publication": "../external.diagram.json"},
                "path": "invalid-review.html",
            }),
        ]:
            refusal=await client.call_tool(name,value)
            assert refusal.is_error and "DIAGRAMENGINE:" in refusal.content[0].text
            count+=1
        assert all((workspace/name).is_file() for name in ("reviewed.html", "reviewed.pptx", "source-review.html"))
        assert not (workspace/"invalid-review.html").exists()
    return {"native_calls":calls,"expected_refusals":count,"tools":len(catalog),"exact":True}


if __name__ == "__main__":
    if len(sys.argv) == 2:
        target=Path(sys.argv[1]).resolve()
        target.mkdir()
        print(json.dumps(asyncio.run(verify(target))))
    else:
        with tempfile.TemporaryDirectory() as target:
            print(json.dumps(asyncio.run(verify(Path(target)))))
