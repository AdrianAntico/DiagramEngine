"""Verify a linked technical publication from an installed DiagramEngine."""
import argparse
import json
from pathlib import Path
import re
import subprocess
import sys
from xml.etree import ElementTree
from zipfile import ZipFile

from diagramengine import DecomposeSource, Open
from playwright.sync_api import expect, sync_playwright


STUDIO_EXPORT = """
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
const [studio, source, output, python] = process.argv.slice(1);
const runtime = name => import(pathToFileURL(studio + "/dist/" + name + ".mjs"));
const {project, parseData} = await runtime("project");
const {exportPowerPoint} = await runtime("runner");
const base = parseData(await readFile(source,"utf8"));
await exportPowerPoint({...project(base.title),base},output,python,"source-hierarchy");
"""


def verify_pptx(path, count):
    namespaces = {"p": "http://schemas.openxmlformats.org/presentationml/2006/main",
                  "a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
    with ZipFile(path) as deck:
        slides = [ElementTree.fromstring(deck.read(f"ppt/slides/slide{i}.xml"))
                  for i in range(1, count + 1)]
    shape_count = sum(len(slide.findall(".//p:sp", namespaces)) for slide in slides)
    connector_count = sum(len(slide.findall(".//p:cxnSp", namespaces)) for slide in slides)
    attached = sum(len(slide.findall(".//a:stCxn", namespaces)) for slide in slides)
    assert shape_count and connector_count and attached
    return {"slides": count, "nativeShapes": shape_count, "nativeConnectors": connector_count,
            "nativeStartAttachments": attached}


def verify(source_path, output, studio):
    output.mkdir(parents=True)
    source = Open(source_path)
    assert DecomposeSource(source)["status"] == "decomposed"
    deck = output / "source-hierarchy.pptx"
    subprocess.run(
        ["node", "--input-type=module", "-e", STUDIO_EXPORT, str(studio), str(source_path),
         str(deck), sys.executable],
        check=True, timeout=90,
    )
    book = Open(deck.with_suffix(".diagram.json"))
    assert book["pages"][-1] == source
    assert deck.with_suffix(".slides.json").is_file()
    receipt = verify_pptx(deck, len(book["pages"]))

    index = book["pages"][0]["metadata"]["publicationIndex"]
    assert index["sourceHierarchy"]["status"] == "decomposed"
    pages = {page["id"]: page for page in book["pages"][:-1]}
    originals = {row["id"]: row["page"] for row in index["nodes"]}
    edges = {row["id"]: row["page"] for row in index["edges"]}
    overview = book["pages"][0]
    links = {link["page"]: link["node"] for link in overview["metadata"]["publication"]["links"]}
    edge = next(edge for edge in source["edges"] if edge["EdgeParams"]["direction"] == "directed"
                and originals[edge["source"]] in links
                and originals[edge["source"]] != originals[edge["target"]]
                and pages[edges[edge["id"]]]["metadata"]["publication"]["kind"] == "relationships")
    labels = {node["id"]: node["label"] or json.dumps(node["id"]) for node in source["nodes"]}
    description = f"{labels[edge['source']]} \u2192 {labels[edge['target']]}"
    if edge["label"]:
        description = f"{edge['label']} / {description}"

    with sync_playwright() as driver, driver.chromium.launch(channel="chrome", headless=True) as browser:
        page = browser.new_page(viewport={"width": 1120, "height": 780})
        page.set_default_timeout(7500)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(deck.with_suffix(".html").as_uri())
        nav = page.get_by_role("navigation", name="Diagram document")
        panel = page.get_by_role("region", name="Publication index")

        def current():
            state = page.evaluate("document.querySelector('[data-de-page]').diagramEngine.Inspect()")
            return state["document"]["id"], state["selection"]

        def canvas_node(identity):
            encoded = json.dumps(json.dumps(identity))
            return page.locator(".react-flow__node").filter(has=page.locator(f"[data-de-node={encoded}]"))

        origin = originals[edge["source"]]
        canvas_node(links[origin]).press("Enter")
        nav.get_by_role("button", name="Open selected section").press("Enter")
        assert current()[0] == origin
        page.screenshot(path=output / "linked-detail.png", animations="disabled")
        canvas_node(edge["source"]).press("Enter")
        relationship = panel.get_by_role("button", name=description, exact=False)
        if not relationship.is_visible():
            panel.get_by_text(re.compile(r"^Relationships for ")).press("Enter")
        relationship.press("Enter")
        assert current() == (edges[edge["id"]], {"nodes": [], "edges": [edge["id"]]})
        port = edge["EdgeParams"]["target_port"]
        label = "Target:" if port is None else f"Target at port {port}:"
        panel.get_by_role("button", name=label, exact=False).press("Enter")
        assert current() == (originals[edge["target"]], {"nodes": [edge["target"]], "edges": []})
        page.set_viewport_size({"width": 390, "height": 780})
        expect(nav.get_by_text("Export and print", exact=True)).to_be_visible()
        assert not page.evaluate("document.documentElement.scrollWidth > innerWidth")
        page.screenshot(path=output / "linked-destination-phone.png", animations="disabled")

        nav.get_by_text("Export and print", exact=True).press("Enter")
        with page.expect_download() as saved:
            nav.get_by_role("button", name="Save document").press("Enter")
        saved.value.save_as(output / "browser-saved.diagram.json")
        assert Open(output / "browser-saved.diagram.json") == book
        page.set_viewport_size({"width": 1120, "height": 780})
        with page.expect_popup() as printed:
            nav.get_by_role("button", name="Print document").press("Enter")
        preview = printed.value
        figures = preview.locator("main > svg")
        expect(figures).to_have_count(len(book["pages"]), timeout=30000)
        assert figures.first.locator("path[data-edge-id]").count() > 0
        (output / "overview.svg").write_text(figures.first.evaluate(
            "image => new XMLSerializer().serializeToString(image)"), encoding="utf-8")
        preview.pdf(path=output / "source-hierarchy.pdf", prefer_css_page_size=True, print_background=True)
        assert not errors, errors

    receipt.update({"browser": "headless Chrome", "viewportWidths": [1120, 390],
                    "relationship": [edge["id"], edge["source"], edge["target"]],
                    "exactReaderSave": True, "exactSourceAppendix": True, "nativeStudioRunner": True})
    (output / "receipt.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(receipt))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--studio", type=Path, default=Path(__file__).resolve().parents[1] / "studio")
    arguments = parser.parse_args()
    verify(arguments.source.resolve(strict=True), arguments.output.resolve(), arguments.studio.resolve(strict=True))
