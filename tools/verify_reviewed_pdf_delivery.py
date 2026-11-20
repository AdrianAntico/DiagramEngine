"""Prepare and deliver a visually reviewed native diagram of the CPython reference."""

import argparse
import asyncio
from base64 import b64decode
from hashlib import sha256
from io import BytesIO
import json
import os
from pathlib import Path
import shutil
import sys
from xml.etree import ElementTree
from zipfile import ZipFile

import diagramengine as de
from mcp import Client, StdioServerParameters
from PIL import Image
from playwright.async_api import async_playwright


PDF_SHA256 = "6f9af488b84b5af4c1aaba961d7ddf04ee39b636f31f0a80ccc8260c21e59fc6"
PAGES = [11, 12, 13, 16]
FRAME = {"width": 1600, "height": 900, "minimum_label_size": 16}
DESIGN = {
    "theme": {"mode": "ink", "background": "#12202D", "foreground": "#ECF5F8",
              "node_background": "#1C3544", "accent": "#8BD8CD", "font_family": "Arial"},
    "node_style": {"fill": "#1D3544", "color": "#EBF5F7", "border_color": "#6A8E9D",
                   "shadow": False, "radius": 9},
    "edge_style": {"color": "#7DB4B6", "opacity": .85, "width": 2},
    "typography": {"font_family": "Arial", "heading_family": "Georgia", "body_size": 24},
}


def picture(response):
    image, = (item for item in response.content if item.type == "image")
    return b64decode(image.data, validate=True)


def relationships(document):
    return [(edge["id"], edge["source"], edge["target"], edge["metadata"]) for edge in document["edges"]]


async def edit_delivery(native, root):
    target = next(node for node in native["nodes"] if node["metadata"]["pdf_bookmark"]["path"] == [1])
    revised = "Introduction (review draft)\nPage 11"
    bundle = root / "delivery/diagram.diagram.json"
    before = bundle.read_bytes()
    async with async_playwright() as driver:
        browser = await driver.chromium.launch(channel="chrome", headless=True)
        try:
            context = await browser.new_context(viewport={"width": 1400, "height": 920})
            context.set_default_timeout(12000)
            url = "https://diagramengine.invalid/author"
            content = "<!doctype html><meta charset=utf-8><title>Native PDF authoring</title>" + str(
                de.Render(de.Open(bundle), mode="author"))

            async def serve(route):
                if route.request.is_navigation_request() and route.request.url == url:
                    await route.fulfill(content_type="text/html; charset=utf-8", body=content)
                else:
                    await route.abort()

            await context.route("**/*", serve)
            page = await context.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            await page.goto(url, wait_until="load")
            try:
                await page.wait_for_function("Boolean(document.querySelector('[data-de-mount]')?.diagramEngine)")
            except Exception as error:
                raise AssertionError(f"Installed author mount failed: {errors}") from error
            await page.locator("[data-de-node]").filter(has_text="Introduction").dblclick()
            await page.get_by_role("textbox", name="Direct label").fill(revised)
            await page.get_by_role("button", name="Save label", exact=True).click()
            snapshot = "() => document.querySelector('[data-de-mount]').diagramEngine.Save()"
            edited = de.Open(await page.evaluate(snapshot))
            assert edited == de.Update(native, target["id"], label=revised)
            await page.get_by_role("button", name="Undo", exact=True).click()
            assert de.Open(await page.evaluate(snapshot)) == native
            await page.get_by_role("button", name="Redo", exact=True).click()
            assert de.Open(await page.evaluate(snapshot)) == edited
            await context.close()
        finally:
            await browser.close()
    path = root / "author-draft.diagram.json"
    de.Save(edited, path)
    assert de.Open(path) == edited and bundle.read_bytes() == before
    return target["id"]


async def prepare(call, root):
    source = (await call("diagram_import_pdf_navigation", path="reference.pdf", pages=PAGES,
                         title="Python Language Reference · Selected lexical structure")).structured_content
    assert source["metadata"]["source"]["sha256"] == PDF_SHA256
    assert len(source["nodes"]) == 11 and len(source["edges"]) == 9
    base = (await call("diagram_arrange", document=source)).structured_content
    stacked = (await call("diagram_arrange", document=source, LayoutParams={
        **source["LayoutParams"], "direction": "TB", "gap": 85, "rank_gap": 62,
    })).structured_content
    ink = (await call("diagram_restyle", document=source, design=DESIGN)).structured_content
    for node in source["nodes"]:
        path = node["metadata"]["pdf_bookmark"]["path"]
        if len(path) > 2:
            continue
        top = len(path) == 1
        accent = "#9AE1CA" if path[0] == 2 else "#ABC8F5"
        placement = next(item for item in ink["nodes"] if item["id"] == node["id"])
        style = {**placement["NodeStyleParams"], "fill": "#305363" if top else "#244050",
                 "color": "#F4FBFA", "border_color": accent, "border_width": 2 if top else 1.4,
                 "font_size": 26 if top else 24}
        ink = (await call("diagram_update", document=ink, target=node["id"], NodeStyleParams=style)).structured_content
    ink = (await call("diagram_arrange_for_frame", document=ink, width=1600, height=900,
                      reflow=True, minimum_font_size=24)).structured_content
    versions = {"Source arrangement": base, "Top-down paper": stacked, "Typographic ink": ink}
    for index, document in enumerate(versions.values(), 1):
        assert relationships(document) == relationships(source)
        assert document["metadata"]["source"] == source["metadata"]["source"]
        assert [(n["id"], n["label"], n["metadata"]) for n in document["nodes"]] == [
            (n["id"], n["label"], n["metadata"]) for n in source["nodes"]
        ]
        await call("diagram_save", document=document, path=f"candidate-{index}.diagram.json")
    result = await call("diagram_compare_previews", candidates=versions, output="comparison",
                        channel="chrome", include_png=True, **FRAME)
    report = result.structured_content
    assert report["sameTopology"]
    assert picture(result) == (root / "comparison/comparison.png").read_bytes()
    return report


async def refine(call, root):
    initial = (await call("diagram_open", path="candidate-3.diagram.json")).structured_content
    revised = initial
    # The full-size first review broke "Introduction" inside the word. Let the
    # layout work with readable card widths instead of fitting denser columns.
    for node in initial["nodes"]:
        depth = len(node["metadata"]["pdf_bookmark"]["path"])
        revised = (await call("diagram_update", document=revised, target=node["id"],
                              NodeParams={**node["NodeParams"], "width": 278 if depth == 1 else 264, "height": 94},
                              NodeStyleParams={**node["NodeStyleParams"], "font_size": 25 if depth == 1 else 20})).structured_content
    revised = (await call("diagram_arrange", document=revised, LayoutParams={
        **initial["LayoutParams"], "direction": "TB", "gap": 30, "rank_gap": 106,
    })).structured_content
    lanes = (await call("diagram_arrange", document=revised, LayoutParams={
        **initial["LayoutParams"], "direction": "LR", "gap": 26, "rank_gap": 115,
    })).structured_content
    versions = {"First ink proof": initial, "Wider title cards": revised, "Chapter lanes": lanes}
    (root / "refined").mkdir()
    for index, document in enumerate(versions.values(), 1):
        assert relationships(initial) == relationships(document)
        assert [(n["id"], n["label"], n["metadata"]) for n in initial["nodes"]] == [
            (n["id"], n["label"], n["metadata"]) for n in document["nodes"]
        ]
        assert initial["metadata"]["source"] == document["metadata"]["source"]
        await call("diagram_save", document=document, path=f"refined/candidate-{index}.diagram.json")
    comparison = await call("diagram_compare_previews",
                            candidates=versions,
                            output="refined/comparison", channel="chrome", include_png=True, **FRAME)
    assert comparison.structured_content["sameTopology"]
    assert picture(comparison) == (root / "refined/comparison/comparison.png").read_bytes()
    first, wider, chapter_lanes = comparison.structured_content["candidates"]
    assert first["text"]["splitWords"] == 1
    for entry in (wider, chapter_lanes):
        assert all(entry["text"][key] == 0 for key in ("splitWords", "clipped", "small", "covered", "lowContrast"))
    return comparison.structured_content


async def deliver(call, root, candidate, region):
    report = json.loads((root / "comparison/comparison.json").read_bytes())
    index, reviewed = next((i, value) for i, value in enumerate(report["candidates"], 1) if value["name"] == candidate)
    native = (await call("diagram_open", path=f"candidate-{index}.diagram.json")).structured_content
    inspected = await call("diagram_inspect_preview", review="comparison", candidate=candidate)
    selected = root / "comparison" / reviewed["artifacts"]["png"]["path"]
    full = selected.read_bytes()
    assert sha256(full).hexdigest() == inspected.structured_content["image"]["sha256"]
    if inspected.structured_content["image"]["inline"]:
        assert picture(inspected) == full
    fragment = await call("diagram_inspect_preview", review="comparison", candidate=candidate, region=region)
    cropped = picture(fragment)
    x, y, w, h = region
    with Image.open(BytesIO(cropped)) as actual, Image.open(selected) as full:
        assert actual.tobytes() == full.crop((x, y, x + w, y + h)).tobytes()
    (root / "selected-region.png").write_bytes(cropped)
    inspection = fragment.structured_content
    expected = inspection["image"]["sourcePngSha256"]
    changed = (await call("diagram_update", document=native, title="Unreviewed title")).structured_content
    arguments = {"review": "comparison", "candidate": candidate, "output": "delivery",
                 "expected_png_sha256": expected}
    refused = await call("diagram_export_reviewed", expected_error="Native document changed",
                         document=changed, **arguments)
    assert refused.is_error and not (root / "delivery").exists()
    result = (await call("diagram_export_reviewed", document=native, **arguments)).structured_content
    delivery = root / "delivery"
    for item in result["artifacts"]:
        data = (delivery / item["path"]).read_bytes()
        assert len(data) == item["bytes"] and sha256(data).hexdigest() == item["sha256"]
    for name in ("diagram.svg", "preview.png", "review.json"):
        assert (delivery / name).read_bytes() == (selected.parent / name).read_bytes()
    assert de.Open(delivery / "diagram.diagram.json") == native
    source = delivery / "diagram.py"
    namespace = {}
    exec(compile(source.read_text(encoding="utf-8"), str(source), "exec"), namespace)
    assert namespace["diagram"] == native
    with ZipFile(delivery / "diagram.pptx") as product:
        slide = ElementTree.fromstring(product.read("ppt/slides/slide1.xml"))
        connectors = slide.findall(".//{*}cxnSp")
        assert len(connectors) == len(native["edges"])
        assert all(link.find(".//{*}stCxn") is not None and link.find(".//{*}endCxn") is not None for link in connectors)
    edited = await edit_delivery(native, root)
    evidence = {"sourceSha256": PDF_SHA256, "pages": PAGES, "reviewed": reviewed, "region": inspection["image"],
                "delivery": result, "attachedOfficeConnectors": len(connectors),
                "bookmarkProofs": len(native["nodes"]), "pythonReconstruction": True, "staleRevisionRefused": True,
                "browserEdit": {"id": edited, "undoRedo": True, "reopenedDraft": True}}
    (root / "qualification.json").write_text(json.dumps(evidence, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return evidence


async def run(options):
    root = options.output.resolve()
    if options.operation == "prepare":
        initial = options.pdf.resolve()
        assert sha256(initial.read_bytes()).hexdigest() == PDF_SHA256
        root.mkdir()
        shutil.copyfile(initial, root / "reference.pdf")
    settings = StdioServerParameters(command=sys.executable,
        args=["-m", "diagramengine", "--workspace", str(root), "mcp"], env=dict(os.environ))
    async with Client(settings) as client:
        async def call(name, expected_error=None, **arguments):
            response = await client.call_tool(name, arguments)
            if expected_error is None:
                assert not response.is_error, (name, response.content)
            else:
                assert response.is_error and expected_error in str(response.content)
            return response

        if options.operation in ("prepare", "refine"):
            result = await (prepare(call, root) if options.operation == "prepare" else refine(call, root))
            print(json.dumps([{key: item[key] for key in ("name", "text", "scale")} for item in result["candidates"]]))
        else:
            result = await deliver(call, root, options.candidate, options.region)
            print(json.dumps({"candidate": options.candidate, "files": len(result["delivery"]["artifacts"]),
                              "attachedOfficeConnectors": result["attachedOfficeConnectors"]}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="operation", required=True)
    build = commands.add_parser("prepare")
    build.add_argument("pdf", type=Path)
    build.add_argument("output", type=Path)
    revise = commands.add_parser("refine")
    revise.add_argument("output", type=Path)
    export = commands.add_parser("deliver")
    export.add_argument("output", type=Path)
    export.add_argument("candidate")
    export.add_argument("--region", type=int, nargs=4, required=True)
    asyncio.run(run(parser.parse_args()))
