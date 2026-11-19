"""Verify an installed agent workflow from five pinned CRAN DESCRIPTION files."""
import argparse
import asyncio
from collections import Counter
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import shutil
import sys
from time import perf_counter
from xml.etree import ElementTree
from zipfile import ZipFile

import diagramengine as de
from mcp import Client, StdioServerParameters


PINNED = {
    "dplyr": ("1.1.4", "06ef8e6cc5733be9a25c0afef908a9a62977c0a0a8ae6b52c255f88bc20cf701"),
    "pillar": ("1.9.0", "05c73738a181976ddc2e1e519e9237eae8a727ac582295f2d84ff963072691c4"),
    "rlang": ("1.1.4", "709815f1e0e0f97b710b77598c5556f22f90f2247250a8f01da3bf902b301a85"),
    "tibble": ("3.2.1", "570af67dea52a421c824becab726f3345dbbb69234c5b284623984b52ee64b03"),
    "vctrs": ("0.6.5", "c3be60259630162ca8cac6c9c3221b0173456e337aab32bc28f3581ce587d7bc"),
}


def check_source_spans(document, source):
    declared = 0
    by_field = Counter()
    for edge in document["edges"]:
        evidence = edge["metadata"]
        description = evidence["description"]
        lines = (source / description["path"]).read_bytes().splitlines(keepends=True)
        for token in evidence["declarations"]:
            first, last = token["source_lines"]
            data = b"".join(lines[first - 1:last])
            assert token["literal"].encode("ascii") in data
            assert edge["target"] == "r-package:" + token["package"]
            assert token["field"] == evidence["field"]
            assert token["operator"] is None or re.fullmatch(r"[<>=!]+", token["operator"])
            declared += 1
            by_field[token["field"]] += 1
    assert declared == document["metadata"]["source"]["declarations"]
    return dict(by_field)


async def verify(source, output):
    for package, (_, digest) in PINNED.items():
        assert sha256((source / package / "DESCRIPTION").read_bytes()).hexdigest() == digest
    output.mkdir()
    local = output / "release-source"
    shutil.copytree(source, local)
    configuration = StdioServerParameters(
        command=sys.executable,
        args=["-m", "diagramengine", "--workspace", str(output), "mcp"],
        env=dict(os.environ),
    )
    timings = {}
    async with Client(configuration) as client:
        async def call(name, **options):
            started = perf_counter()
            response = await client.call_tool(name, options)
            timings.setdefault(name, []).append(round(perf_counter() - started, 3))
            assert not response.is_error, (name, response.content)
            return response.structured_content

        tool, = (t for t in (await client.list_tools()).tools if t.name == "diagram_import_r_package_source")
        props = tool.input_schema["properties"]
        assert props["include_uninspected"]["type"] == "boolean"
        assert props["fields"]["anyOf"][0]["items"]["enum"] == ["Depends", "Imports", "LinkingTo", "Suggests", "Enhances"]
        full = await call("diagram_import_r_package_source", source_root="release-source")
        assert {item["package"]: (item["version"], item["sha256"])
                for item in full["metadata"]["source"]["files"]} == PINNED
        declarations = check_source_spans(full, local)
        assert "Suggests" in declarations and "Enhances" in declarations
        await call("diagram_save", document=full, path="all-declarations.diagram.json")

        selected = await call("diagram_import_r_package_source", source_root="release-source",
                              fields=["Imports"], include_uninspected=False)
        assert len(selected["nodes"]) == 5 and len(selected["edges"]) == 10
        links = [item["id"] for item in selected["edges"]]
        subset = await call("diagram_dependency_view", document=selected, edges=links,
                            targets=["r-package:dplyr"], prerequisite_end="target",
                            id="dplyr-selected-imports", title="dplyr declared imports across five CRAN releases")
        chosen = subset["document"]
        assert {item["id"] for item in chosen["edges"]} == set(links)
        for edge in chosen["edges"]:
            # The focused diagram shows version constraints in place of repeating one field caption.
            entry, = edge["metadata"]["declarations"]
            label = f'{entry["operator"]} {entry["version"]}' if entry["version"] else ""
            chosen = await call("diagram_update", document=chosen, target=edge["id"], kind="edge", label=label)
        arranged = await call("diagram_arrange_for_frame", document=chosen, width=1600, height=900,
                              reflow=True, minimum_font_size=24)
        proposal = await call("diagram_separate_channels", document=arranged, ids=links)
        routed = proposal["document"]
        captions = await call("diagram_separate_captions", document=routed)
        final = captions["document"]
        assert {e["id"]: e["metadata"] for e in final["edges"]} == {e["id"]: e["metadata"] for e in selected["edges"]}
        rendered = await call("diagram_render_preview", document=final, output="preview", channel="chrome",
                              width=1600, height=900, minimum_label_size=15, pdf=True)
        assert rendered["text"]["clipped"] == rendered["text"]["small"] == rendered["text"]["lowContrast"] == 0
        await call("diagram_save", document=final, path="imports.diagram.json")
        assert await call("diagram_open", path="imports.diagram.json") == final
        await call("diagram_export", document=final, path="imports.pptx", format="pptx")
        await call("diagram_export", document=final, path="imports.html", format="html", mode="reader")
        for language in ("r", "python"):
            generated = await call("diagram_code", document=final, language=language)
            (output / ("imports.R" if language == "r" else "imports.py")).write_text(generated["code"], encoding="utf-8")
        namespace = {}
        exec(compile((output / "imports.py").read_text(encoding="utf-8"), "imports.py", "exec"), namespace)
        assert namespace["diagram"] == final and de.Open(output / "imports.diagram.json") == final

    ns = {"p": "http://schemas.openxmlformats.org/presentationml/2006/main",
          "a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
    with ZipFile(output / "imports.pptx") as deck:
        slide = ElementTree.fromstring(deck.read("ppt/slides/slide1.xml"))
        assert len(slide.findall(".//p:cxnSp", ns)) == 10
        assert len(slide.findall(".//a:stCxn", ns)) == len(slide.findall(".//a:endCxn", ns)) == 10
    receipt = {
        "declaredFiles": full["metadata"]["source"]["files"], "declarationsByField": declarations,
        "allNodes": len(full["nodes"]), "allEdges": len(full["edges"]), "focusedNodes": 5, "focusedEdges": 10,
        "routeProposal": {"status": proposal["status"], "before": proposal["before"], "after": proposal["after"]},
        "captionConflictsRemaining": captions["remaining"], "render": rendered["text"],
        "elapsedSecondsByMcpOperation": timings, "humanDiagramEdits": 0, "officeAttachments": 10,
    }
    (output / "receipt.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(receipt, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    arguments = parser.parse_args()
    asyncio.run(verify(arguments.source.resolve(), arguments.output.resolve()))
