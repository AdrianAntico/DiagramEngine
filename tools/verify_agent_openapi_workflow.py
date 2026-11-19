"""Verify one pinned GitHub OpenAPI contract through installed MCP and Chromium."""

import argparse
import asyncio
from base64 import b64decode
from hashlib import sha256
import json
import os
from pathlib import Path
import sys
from urllib.parse import unquote
from xml.etree import ElementTree
from zipfile import ZipFile

from mcp import Client, StdioServerParameters
from pypdf import PdfReader


OPERATIONS = ("issues/list-for-repo", "issues/get", "issues/create")
FIELDS = {"user", "milestone", "repository", "reactions", "sub_issues_summary", "issue_dependencies_summary"}
SOURCE_DIGEST = "6d9bbb20d8865b01464028937f2403954ad46598b4ebd3513dcb1a15b1a84aa7"


def pointer(root, path):
    for key in path.split("/")[1:]:
        key = key.replace("~1", "/").replace("~0", "~")
        root = root[int(key)] if isinstance(root, list) else root[key]
    return root


async def verify(source, output):
    raw = source.read_bytes()
    assert sha256(raw).hexdigest() == SOURCE_DIGEST
    declared = json.loads(raw)
    output.mkdir()
    (output / "contract.json").write_bytes(raw)
    setup = StdioServerParameters(
        command=sys.executable,
        args=["-m", "diagramengine", "--workspace", str(output), "mcp"],
        env=dict(os.environ),
    )
    operations = list(OPERATIONS)
    calls = []
    async with Client(setup) as client:
        async def call(name, **args):
            result = await client.call_tool(name, args)
            assert not result.is_error, (name, result.content)
            calls.append(name)
            return result

        contract = (await call("diagram_import_openapi", path="contract.json", operations=operations,
                               id="github-issue-contracts")).structured_content
        assert contract["metadata"]["source"]["sha256"] == SOURCE_DIGEST
        assert len(contract["nodes"]) == 31 and len(contract["edges"]) == 47
        nodes = {node["id"]: node for node in contract["nodes"]}
        endpoints = [node["id"] for node in nodes.values() if "operation_id" in node["metadata"]]
        assert [nodes[key]["metadata"]["operation_id"] for key in endpoints] == operations
        issue = next(node["id"] for node in nodes.values()
                     if node["metadata"]["source_pointer"] == "/components/schemas/issue")
        references = 0
        selected = []
        success = {}
        for edge in contract["edges"]:
            start, end = edge["source"], edge["target"]
            for evidence in edge["metadata"]["references"]:
                assert pointer(declared, evidence["pointer"]) == evidence["reference"]
                assert unquote(evidence["reference"][1:]) == nodes[end]["metadata"]["source_pointer"]
                references += 1
            if start in endpoints and end == issue:
                status, = {evidence["pointer"].split("/responses/")[1].split("/")[0]
                           for evidence in edge["metadata"]["references"]}
                assert status in ("200", "201")
                success[edge["id"]] = status
                selected.append(edge["id"])
            if start == issue and any(
                any(f"/properties/{name}/" in evidence["pointer"] for name in FIELDS)
                for evidence in edge["metadata"]["references"]
            ):
                selected.append(edge["id"])
        assert len(success) == len(OPERATIONS) and len(selected) == 9
        await call("diagram_save", document=contract, path="full-contract.diagram.json")
        extraction = (await call("diagram_dependency_view", document=contract, edges=selected, targets=endpoints,
                                  id="github-issue-success-contracts", title="GitHub issue success contracts",
                                  prerequisite_end="target")).structured_content
        focus = extraction["document"]
        assert len(focus["nodes"]) == 10 and len(focus["edges"]) == 9
        for node in focus["nodes"]:
            assert node == nodes[node["id"]]

        for endpoint in endpoints:
            evidence = nodes[endpoint]["metadata"]
            operation = pointer(declared, evidence["source_pointer"])
            label = evidence["method"] + "\n" + operation["summary"]
            focus = (await call("diagram_update", document=focus, target=endpoint, label=label,
                                NodeParams={"width": 248, "height": 72})).structured_content
        for edge, status in success.items():
            focus = (await call("diagram_update", document=focus, target=edge, kind="edge", label=status,
                                EdgeStyleParams={"font_size": 14})).structured_content
        focus = (await call("diagram_arrange", document=focus)).structured_content
        focus = (await call("diagram_fit_labels", document=focus)).structured_content
        before_routes = (await call("diagram_review_routes", document=focus)).structured_content
        assert len(before_routes["captions"]["problems"]) == 2
        separated = (await call("diagram_separate_channels", document=focus, ids=selected)).structured_content
        assert separated["status"] == "improved"
        labels = (await call("diagram_separate_captions", document=separated["document"],
                             ids=list(success))).structured_content
        assert labels["moved"] == 2 and labels["remaining"] == 0
        focus = labels["document"]
        rendered = await call("diagram_render_preview", document=focus, output="review", include_png=True,
                              channel="chrome", width=1600, height=900, minimum_label_size=16, pdf=True)
        report = rendered.structured_content
        returned, = (value for value in rendered.content if value.type == "image")
        assert b64decode(returned.data, validate=True) == (output / "review/preview.png").read_bytes()
        assert report["text"]["clipped"] == report["text"]["small"] == report["text"]["lowContrast"] == 0
        assert report["text"]["contrastAssessed"] == report["text"]["labels"] == 13
        route = (await call("diagram_review_routes", document=focus)).structured_content
        assert not route["captions"]["problems"]
        await call("diagram_save", document=focus, path="success.diagram.json")
        assert (await call("diagram_open", path="success.diagram.json")).structured_content == focus
        await call("diagram_export", document=focus, format="html", path="success.html", mode="reader")
        await call("diagram_export", document=focus, format="pptx", path="success.pptx")
        for language in ("python", "r"):
            generated = (await call("diagram_code", document=focus, language=language)).structured_content
            (output / ("success.py" if language == "python" else "success.R")).write_text(
                generated["code"], encoding="utf-8")

    pdf = PdfReader(output / "review/diagram.pdf")
    assert len(pdf.pages) == 1
    extracted = pdf.pages[0].extract_text()
    assert all(phrase in extracted for phrase in ("Create an issue", "List repository issues", "200", "201"))
    assert not pdf.pages[0].images
    namespaces = {"p": "http://schemas.openxmlformats.org/presentationml/2006/main",
                  "a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
    with ZipFile(output / "success.pptx") as deck:
        slide = ElementTree.fromstring(deck.read("ppt/slides/slide1.xml"))
        connections = slide.findall(".//p:cxnSp", namespaces)
        assert len(connections) == len(selected)
        assert all(item.find(".//a:stCxn", namespaces) is not None and
                   item.find(".//a:endCxn", namespaces) is not None for item in connections)
    evidence = {
        "source": contract["metadata"]["source"],
        "fullContract": {"nodes": len(contract["nodes"]), "edges": len(contract["edges"]), "exactReferences": references},
        "focusedScope": extraction["scope"],
        "text": report["text"],
        "crossingPairs": len(route["intersections"]["pairs"]),
        "sharedFanPairs": {"before": separated["before"]["sharedPairs"], "after": separated["after"]["sharedPairs"]},
        "captionConflicts": {"before": len(before_routes["captions"]["problems"]), "after": 0},
        "editablePowerPointConnections": len(connections),
        "calls": calls,
        "manualDiagramEdits": 0,
    }
    (output / "receipt.json").write_text(json.dumps(evidence, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({key: value for key, value in evidence.items() if key not in ("focusedScope", "calls")}, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Pinned GitHub OpenAPI JSON document")
    parser.add_argument("output", type=Path, help="Fresh external evidence directory")
    arguments = parser.parse_args()
    asyncio.run(verify(arguments.source.resolve(), arguments.output.resolve()))
