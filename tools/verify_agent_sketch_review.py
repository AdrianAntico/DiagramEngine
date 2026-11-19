"""Reconstruct a pinned sketch and compare the source, evidence and reviewed designs."""

import argparse
import asyncio
from base64 import b64decode
from hashlib import sha256
import json
import os
from pathlib import Path
import sys

from diagramengine import Open
from mcp import Client, StdioServerParameters


SOURCE_SHA = "4a7b96f0c0bcd4df4945e86dee757c60ebc36705762ad7b68f5381c82372429b"


async def verify(original, faithful_file, redesign_file, output):
    raster = original.read_bytes()
    assert sha256(raster).hexdigest() == SOURCE_SHA
    faithful, redesign = Open(faithful_file), Open(redesign_file)
    assert len(faithful["edges"]) == 1 and faithful["edges"][0]["id"] == "observed-login-import"
    edge = faithful["edges"][0]
    assert (edge["source"], edge["target"], edge["EdgeParams"]["direction"]) == (
        "node-126-351", "node-283-354", "directed")
    assert edge["metadata"]["reference_sha256"] == SOURCE_SHA
    assert redesign["edges"] == faithful["edges"]
    assert {n["id"]: n["label"] for n in faithful["nodes"]} == {n["id"]: n["label"] for n in redesign["nodes"]}
    redesigned_nodes = {n["id"]: n for n in redesign["nodes"]}
    for node in faithful["nodes"]:
        edited = redesigned_nodes[node["id"]]
        assert edited["ports"] == node["ports"] and node["label"]
        for field in ("shape", "vertices"):
            assert edited["NodeParams"][field] == node["NodeParams"][field]

    output.mkdir()
    (output / "sketch.jpg").write_bytes(raster)
    setup = StdioServerParameters(command=sys.executable,
        args=["-m", "diagramengine", "--workspace", str(output), "mcp"], env=dict(os.environ))
    async with Client(setup) as client:
        async def call(name, **options):
            response = await client.call_tool(name, options)
            assert not response.is_error, (name, response.content)
            return response

        raw = (await call("diagram_reconstruct_raster", path="sketch.jpg", mode="faithful")).structured_content
        document, observations = raw["document"], raw["observations"]
        assert len(document["nodes"]) == 7 and not document["edges"]
        assert observations["reference"]["sha256"] == SOURCE_SHA
        assert {n["id"]: n["NodeParams"] for n in document["nodes"]} == {
            n["id"]: n["NodeParams"] for n in faithful["nodes"]}
        sources = {"Recovered outlines and OCR": document,
                   "Source-reviewed labels and arrow": faithful, "Fitted native redesign": redesign}
        compared = await call("diagram_compare_previews", candidates=sources, reference="sketch.jpg",
                              output="review", width=1460, height=900, minimum_label_size=16,
                              channel="chrome", include_png=True)
        report = compared.structured_content
        assert report["reference"]["sourceSha256"] == SOURCE_SHA
        assert report["reference"]["matchingCandidates"] == list(sources)
        assert not report["sameTopology"]
        assert report["candidates"][1]["topologySha256"] == report["candidates"][2]["topologySha256"]
        selected = report["candidates"][2]["text"]
        assert selected["labels"] == 7 and selected["clipped"] == selected["small"] == 0
        image, = (part for part in compared.content if part.type == "image")
        sheet = (output / "review" / "comparison.png").read_bytes()
        assert b64decode(image.data, validate=True) == sheet
        assert sha256(sheet).hexdigest() == report["artifacts"]["png"]["sha256"]
        await call("diagram_save", document=redesign, path="selected.diagram.json")
        await call("diagram_export", document=redesign, path="selected.pptx", format="pptx")
        assert Open(output / "selected.diagram.json") == redesign
    receipt = {"reference": report["reference"], "stages": report["candidates"],
               "automaticConnections": 0, "reviewedConnections": 1, "remainingArrows": "not asserted"}
    (output / "receipt.json").write_text(json.dumps(receipt, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({item["name"]: item["text"] for item in report["candidates"]}, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("original", type=Path)
    parser.add_argument("faithful", type=Path)
    parser.add_argument("redesign", type=Path)
    parser.add_argument("output", type=Path)
    paths = parser.parse_args()
    asyncio.run(verify(paths.original.resolve(), paths.faithful.resolve(), paths.redesign.resolve(), paths.output.resolve()))
