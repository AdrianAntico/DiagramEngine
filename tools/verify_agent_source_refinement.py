"""Verify native channel separation and publication in the installed agent workflow."""

import argparse
import asyncio
from base64 import b64decode
from hashlib import sha256
import json
import os
from pathlib import Path
import sys
from xml.etree import ElementTree
from zipfile import ZipFile

import diagramengine as de
from mcp import Client, StdioServerParameters

from verify_agent_source_views import verify_pdf


def native_hash(document):
    payload = json.dumps(document, sort_keys=True, ensure_ascii=True, allow_nan=False, separators=(",", ":"))
    return sha256(payload.encode("ascii")).hexdigest()


async def verify(previous, folder):
    before = de.Open(previous / "focused.diagram.json")
    baseline = json.loads((previous / "LR" / "review.json").read_bytes())
    before_png = (previous / "LR" / "preview.png").read_bytes()
    assert sha256(before_png).hexdigest() == baseline["artifacts"]["png"]["sha256"]
    assert baseline["nativeSha256"] == native_hash(before)
    folder.mkdir()
    (folder / "before.png").write_bytes(before_png)
    settings = StdioServerParameters(
        command=sys.executable,
        args=["-m", "diagramengine", "--workspace", str(folder), "mcp"],
        env=dict(os.environ),
    )

    async with Client(settings) as client:
        async def call(operation, **params):
            result = await client.call_tool(operation, params)
            assert not result.is_error, (operation, result.content)
            return result

        previous_routes = (await call("diagram_review_routes", document=before)).structured_content
        ids = [edge["id"] for edge in before["edges"]]
        proposal = (await call("diagram_separate_channels", document=before, ids=ids)).structured_content
        assert proposal["status"] == "improved"
        revised = proposal["document"]
        assert {key: value for key, value in before.items() if key not in ("nodes", "edges")} == {
            key: value for key, value in revised.items() if key not in ("nodes", "edges")
        }
        for original, updated in zip(before["nodes"], revised["nodes"], strict=True):
            assert {**updated, "ports": original["ports"]} == original
            assert updated["ports"][:len(original["ports"])] == original["ports"]
        for original, updated in zip(before["edges"], revised["edges"], strict=True):
            new_route = updated["EdgeParams"]
            authored = original["EdgeParams"]
            assert {**updated, "EdgeParams": {
                **new_route, "source_port": authored["source_port"], "target_port": authored["target_port"]
            }} == original
        revised_routes = (await call("diagram_review_routes", document=revised)).structured_content
        crossings_before = len(previous_routes["intersections"]["pairs"])
        crossings_after = len(revised_routes["intersections"]["pairs"])
        assert crossings_after < crossings_before

        rendered = await call("diagram_render_preview", document=revised, output="after", width=1600,
                              height=900, minimum_label_size=16, channel="chrome", pdf=True, include_png=True)
        report = rendered.structured_content
        assert report["nativeSha256"] == native_hash(revised)
        assert report["frame"] == baseline["frame"]
        image, = (block for block in rendered.content if block.type == "image")
        assert image.mime_type == "image/png"
        decoded = b64decode(image.data, validate=True)
        assert decoded == (folder / "after" / "preview.png").read_bytes()
        assert sha256(decoded).hexdigest() == report["artifacts"]["png"]["sha256"]
        assert report["text"]["clipped"] == report["text"]["small"] == 0
        verify_pdf(folder / "after" / "diagram.pdf")

        await call("diagram_save", document=revised, path="refined.diagram.json")
        assert (await call("diagram_open", path="refined.diagram.json")).structured_content == revised
        await call("diagram_export", document=revised, path="refined.pptx", format="pptx")
        await call("diagram_export", document=revised, path="refined.html", format="html", mode="reader")

    ns = {"p": "http://schemas.openxmlformats.org/presentationml/2006/main",
          "a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
    with ZipFile(folder / "refined.pptx") as deck:
        slide = ElementTree.fromstring(deck.read("ppt/slides/slide1.xml"))
        connectors = slide.findall(".//p:cxnSp", ns)
        assert len(connectors) == len(ids)
        sites = [connector.find(f".//a:{tag}", ns) for connector in connectors for tag in ("stCxn", "endCxn")]
        assert all(site is not None for site in sites)
        shapes = {}
        for shape in slide.findall(".//p:sp", ns):
            properties = shape.find("p:nvSpPr/p:cNvPr", ns)
            geometry = shape.find("p:spPr/a:custGeom/a:cxnLst", ns)
            if properties is not None and geometry is not None:
                shapes[properties.get("id")] = geometry
        fractional = [site for site in sites if int(site.get("idx")) >= 4]
        assert fractional
        assert all(int(site.get("idx")) < len(shapes[site.get("id")]) for site in fractional)

    receipt = {
        "before": baseline,
        "after": report,
        "routeQuality": {"before": proposal["before"], "after": proposal["after"]},
        "crossingPairs": {"before": crossings_before, "after": crossings_after},
        "nativeConnectorObjects": len(connectors),
        "fractionalNativeAttachments": len(fractional),
        "exactInlineRender": True,
        "manualDiagramEdits": 0,
    }
    (folder / "receipt.json").write_text(json.dumps(receipt, indent=2, allow_nan=False), encoding="utf-8")
    print(json.dumps({key: value for key, value in receipt.items() if key not in ("before", "after")}, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("previous", type=Path, help="Evidence from verify_agent_source_views.py")
    parser.add_argument("output", type=Path, help="Fresh external evidence directory")
    args = parser.parse_args()
    asyncio.run(verify(args.previous.resolve(), args.output.resolve()))
