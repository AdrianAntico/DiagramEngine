"""Verify a rendered caption plate yields an editable native connection."""

import argparse
import json
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

from diagramengine import Code, Diagram, Edge, EdgeParams, EdgeStyleParams, Export
from diagramengine import Node, NodeParams, NodeStyleParams, Open, Save
from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct
from playwright.sync_api import sync_playwright


def reference():
    def card(identity, label, x):
        return Node(identity, label, NodeParams(x=x, y=100, width=165, height=65, shape="rectangle"),
                    NodeStyleParams(fill="#eef7ff", border_color="#29465b", color="#152d40", font_size=22,
                                    font_family="Arial", border_width=3, shadow=False))

    return Diagram([card("request", "Request", 30), card("review", "Review", 620)], [
        Edge("gate", "request", "review", "Requires review", EdgeParams(routing="straight", arrow_size=6),
             EdgeStyleParams(width=3, color="#154f73", font_size=18, font_family="Arial")),
    ], id="service-review", title="Service review")


def verify(target, raster, page):
    observations, proposal = observe_image(raster.read_bytes())
    labels = {node["id"]: node["label"] for node in proposal["nodes"]}
    assert set(labels.values()) == {"Request", "Review"}, proposal
    edge, = proposal["connections"]
    assert (labels[edge["source"]], labels[edge["target"]], edge["direction"], edge["label"]) == (
        "Request", "Review", "directed", "Requires review"), proposal
    assert (edge["source_anchor"], edge["target_anchor"]) == (
        {"side": "right", "offset": 0.5}, {"side": "left", "offset": 0.5})
    assert observations["strokes"][0]["caption"]["text"] == edge["label"]
    diagram = reconstruct(proposal)
    document = target / "faithful.diagram.json"
    Save(diagram, document)
    assert Open(document) == diagram
    replay = {}
    exec(Code(diagram), replay)
    assert replay["diagram"] == diagram

    editable = target / "editable.html"
    Export(diagram, editable)
    page.goto(editable.as_uri())
    page.wait_for_function("document.querySelector('[data-de-mount]')?.diagramEngine?.flow")
    page.get_by_role("button", name="Fit", exact=True).click()
    page.wait_for_function("""() => {
        const path = document.querySelector('.react-flow__edge-path');
        return path?.getTotalLength() > 0 && parseFloat(getComputedStyle(path).strokeWidth) > 0;
    }""")
    caption = page.get_by_role("button", name=f'Connection caption: {edge["label"]}', exact=True)
    caption.wait_for(state="visible")
    page.screenshot(path=target / "editable.png", animations="disabled")
    page.evaluate("""() => {
        const api = document.querySelector('[data-de-mount]').diagramEngine;
        window.captionVerification = {before:api.Save(), flow:api.flow};
    }""")
    caption.press("Enter")
    dialog = page.get_by_role("dialog", name="Edit edge label")
    dialog.get_by_role("textbox", name="Direct label").fill("Reviewed caption")
    dialog.get_by_role("button", name="Save label").click()
    page.get_by_role("button", name="Connection caption: Reviewed caption", exact=True).wait_for(state="visible")
    edit = page.evaluate("""() => {
        const api = document.querySelector('[data-de-mount]').diagramEngine;
        const {before, flow} = window.captionVerification, first = before.edges[0], after = api.Save();
        const retained = api.flow === flow && JSON.stringify(before.nodes) === JSON.stringify(after.nodes)
            && first.source === after.edges[0].source && first.target === after.edges[0].target;
        api.Undo();
        return {retained, changed:after.edges[0].label === 'Reviewed caption',
            undone:JSON.stringify(api.Save()) === JSON.stringify(before)};
    }""")
    assert all(edit.values()), edit
    caption.wait_for(state="visible")
    deck = target / "faithful.pptx"
    Export(diagram, deck)
    ns = {"p": "http://schemas.openxmlformats.org/presentationml/2006/main",
          "a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
    with ZipFile(deck) as source:
        slide = ElementTree.fromstring(source.read("ppt/slides/slide1.xml"))
    join, = slide.findall(".//p:cxnSp/p:nvCxnSpPr/p:cNvCxnSpPr", ns)
    assert join.find("a:stCxn", ns) is not None and join.find("a:endCxn", ns) is not None
    assert edge["label"] in [node.text for node in slide.findall(".//a:t", ns)]
    receipt = {"observations": observations, "proposal": proposal, "editable": edit,
               "round_trip": "fresh native file and generated Python code", "native_attached_connectors": 1}
    (target / "receipt.json").write_text(json.dumps(receipt, indent=2), encoding="utf8")
    print(json.dumps({"regions": len(labels), "edges": len(diagram["edges"]), "editable": edit}))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--source", type=Path, help="Use the immutable reference PNG from the baseline run")
    args = parser.parse_args()
    target = args.output.resolve()
    target.mkdir(exist_ok=True, parents=True)
    with sync_playwright() as playwright, playwright.chromium.launch(channel="chrome", headless=True) as browser:
        page = browser.new_page(viewport={"width": 1140, "height": 780})
        if args.source is not None:
            raster = args.source.resolve()
        else:
            svg, raster = target / "source.svg", target / "source.png"
            Export(reference(), svg)
            page.goto(svg.as_uri())
            page.locator("svg").screenshot(path=raster)
        verify(target, raster, page)


if __name__ == "__main__":
    main()
