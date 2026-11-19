"""Qualify the production dependency diagram through installed native APIs and Chrome."""
import argparse
import json
from pathlib import Path
import runpy
from zipfile import ZipFile
import xml.etree.ElementTree as ET

from playwright.sync_api import sync_playwright

from diagramengine import ArrangeForFrame, Code, Export, Open, Restyle, Save


def connections(diagram):
    return [(edge["id"], edge["source"], edge["target"], edge["EdgeParams"]["direction"], edge["metadata"])
            for edge in diagram["edges"]]


def objects(diagram):
    return [(node["id"], node["label"], node["NodeParams"]["parent"], node["metadata"])
            for node in diagram["nodes"]]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("source", "baseline", "evidence"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    args.evidence.mkdir()
    source, baseline = Open(args.source), Open(args.baseline)
    width, height = 1440, 900
    proposal = ArrangeForFrame(source, width=width, height=height, reflow=True, minimum_font_size=20)
    assert objects(proposal) == objects(source) == objects(baseline)
    assert connections(proposal) == connections(source) == connections(baseline)
    assert proposal["metadata"] == source["metadata"] == baseline["metadata"]
    assert Open(args.source) == source
    namespace = {}
    exec(Code(proposal), namespace)
    assert namespace["diagram"] == proposal
    Save(proposal, args.evidence / "frame.diagram.json")
    assert Open(args.evidence / "frame.diagram.json") == proposal

    builder = Path(__file__).resolve().parents[1] / "examples/overview-detail-publication.py"
    book = runpy.run_path(str(builder))["overview_detail"](source)
    overview, *details, appendix = book["pages"]
    assert appendix == source and len(details) == 3
    grouped_ids = {edge_id for edge in overview["edges"] for edge_id in edge["metadata"]["source_connections"]}
    interior = {edge["id"] for page in details for edge in page["edges"]}
    assert interior.isdisjoint(grouped_ids)
    assert interior | grouped_ids == {edge["id"] for edge in source["edges"]}

    reader = args.evidence / "overview-and-details.html"
    Export(book, reader, mode="reader")
    deck = args.evidence / "overview-and-details.pptx"
    Export(book, deck)
    assert Open(deck.with_suffix(".diagram.json")) == book
    office = {"p": "http://schemas.openxmlformats.org/presentationml/2006/main",
              "a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
    with ZipFile(deck) as archive:
        for index, page in enumerate(book["pages"], 1):
            slide = ET.fromstring(archive.read(f"ppt/slides/slide{index}.xml"))
            assert len(slide.findall(".//p:cxnSp", office)) == len(page["edges"])
            for edge in slide.findall(".//p:cxnSp", office):
                assert len(edge.findall(".//a:stCxn", office)) == len(edge.findall(".//a:endCxn", office)) == 1

    metrics = {}
    by_title = {page["title"]: page for page in details}
    design_example = builder.with_name("design-system.py")
    night = runpy.run_path(str(design_example))["designs"]()[1]
    styled = Restyle(by_title["studio/"], night)
    assert objects(styled) == objects(by_title["studio/"])
    assert connections(styled) == connections(by_title["studio/"])
    assert styled["ThemeParams"] != by_title["studio/"]["ThemeParams"]
    variants = {"authored": source, "existing-elk": baseline, "frame": proposal,
                "overview": overview, "detail-js": by_title["js/"], "detail-studio": by_title["studio/"],
                "detail-schema": by_title["schema.json"], "styled-studio": styled}
    with sync_playwright() as playwright, playwright.chromium.launch(channel="chrome", headless=True) as browser:
        tab = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
        tab.set_default_timeout(10000)
        errors = []
        tab.on("pageerror", lambda error: errors.append(str(error)))
        for name, diagram in variants.items():
            html = args.evidence / f"{name}.html"
            Export(diagram, html, mode="reader")
            tab.goto(html.resolve().as_uri())
            tab.wait_for_function("Array.from(document.querySelectorAll('div')).some(node=>node.diagramEngine)")
            rendered = tab.evaluate("""() => {
                const api = Array.from(document.querySelectorAll('div')).find(node=>node.diagramEngine).diagramEngine;
                return {svg:api.Export('svg'), routes:api.Routing()};
            }""")
            svg = rendered["svg"]
            (args.evidence / f"{name}.svg").write_text(svg, encoding="utf-8")
            tab.set_content('<body style="margin:0"><main></main></body>')
            metrics[name] = tab.evaluate("""({svg,width,height})=>{
                const host = document.querySelector("main");
                host.innerHTML=svg;
                const image = host.firstElementChild, b=image.viewBox.baseVal;
                const scale=Math.min(width/b.width,height/b.height);
                image.setAttribute("width",width); image.setAttribute("height",height);
                const fonts=[...image.querySelectorAll("text[font-size]")]
                    .filter(element=>element.textContent.trim()).map(element=>+element.getAttribute("font-size"));
                return {viewBox:[b.x,b.y,b.width,b.height],smallestFittedLabelPx:Math.min(...fonts)*scale};
            }""", {"svg": svg, "width": width, "height": height})
            metrics[name]["nodes"] = len(diagram["nodes"])
            metrics[name]["connections"] = len(diagram["edges"])
            metrics[name]["routesWithObstacles"] = sum((route["collisions"] or 0) > 0 for route in rendered["routes"])
            tab.locator("main").screenshot(path=args.evidence / f"{name}.png")
        assert not errors, errors
    result = {"figures": metrics, "appendixExact": True, "typedContentExact": True,
              "overviewLinks": len(grouped_ids), "detailLinks": len(interior),
              "pptxPages": len(book["pages"]), "allOfficeAttachments": True}
    (args.evidence / "results.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
