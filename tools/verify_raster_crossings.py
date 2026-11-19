"""Verify that rendered color-separated routes reconstruct and remain editable."""

import argparse
import json
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

from diagramengine import Code, Diagram, Edge, EdgeParams, EdgeStyleParams, Export, Node, NodeParams
from diagramengine import NodeStyleParams, Open, Port, Save, ThemeParams
from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct
from playwright.sync_api import sync_playwright


def native_reference():
    def card(identity, label, x, y, side):
        return Node(identity, label, NodeParams(x=x, y=y, width=156, height=64, shape="rectangle"),
                    NodeStyleParams(fill="#f5fcff", border_color="#25537a", color="#173b53",
                                    font_family="Arial", font_size=22, border_width=3, shadow=False),
                    ports=[Port(side, side=side)])

    def link(identity, start, end, source, target, waypoints, color, direction):
        return Edge(identity, start, end,
                    EdgeParams=EdgeParams(routing="orthogonal", source_port=source, target_port=target,
                                          waypoints=waypoints, direction=direction, arrow_size=6),
                    EdgeStyleParams=EdgeStyleParams(color=color, width=3))

    return Diagram([
        card("intake", "Intake", 32, 170, "right"),
        card("publish", "Publish", 740, 355, "left"),
        card("monitor", "Monitor", 448, 34, "bottom"),
        card("alarm", "Pager", 486, 614, "top"),
    ], [
        link("records", "intake", "publish", "right", "left", [(264, 202), (264, 387)],
             "#1c527e", "bidirectional"),
        link("alerts", "monitor", "alarm", "bottom", "top", [(526, 278), (564, 278)],
             "#aa452b", "directed"),
    ], id="operations", title="Intake and monitoring", ThemeParams=ThemeParams(background="#fafcff"))


def verify_reference(page, svg, target, expected, bends):
    page.goto(svg.resolve().as_uri())
    raster = target / "reference.png"
    page.locator("svg").screenshot(path=raster)
    observations, proposal = observe_image(raster.read_bytes())
    labels = {node["id"]: node["label"] for node in proposal["nodes"]}

    def pair(edge):
        ends = [labels[edge["source"]], labels[edge["target"]]]
        return tuple(sorted(ends) if edge["direction"] == "bidirectional" else ends)

    assert {pair(edge): edge["direction"] for edge in proposal["connections"]} == expected, proposal
    marks = [item.get("color_crossing") for item in observations["strokes"]]
    assert len(marks) == 2 and marks[0] and marks[0] == marks[1], observations
    assert all(len(edge.get("waypoints", ())) == bends for edge in proposal["connections"])
    assert len(labels) == 4
    diagram = reconstruct(proposal)
    path = target / "faithful.diagram.json"
    Save(diagram, path)
    assert Open(path) == diagram
    result = {}
    exec(Code(diagram), result)
    assert result["diagram"] == diagram
    html = target / "editable.html"
    Export(diagram, html)
    page.goto(html.resolve().as_uri())
    page.wait_for_function("document.querySelector('[data-de-mount]')?.diagramEngine?.flow")
    page.get_by_role("button", name="Fit", exact=True).click()
    page.wait_for_function("document.querySelectorAll('.react-flow__edge-path').length === 2")
    page.screenshot(path=target / "editable.png", animations="disabled")
    edit = page.evaluate("""() => {
        const api = document.querySelector('[data-de-mount]').diagramEngine;
        const before = api.Save(), flow = api.flow;
        const first = before.edges[0];
        api.Update({target:first.id, kind:'edge', label:'Reviewed connection'});
        const after = api.Save();
        const retained = api.flow === flow &&
            JSON.stringify(after.nodes) === JSON.stringify(before.nodes) &&
            JSON.stringify(after.edges[1]) === JSON.stringify(before.edges[1]);
        api.Undo();
        return {retained, changed:after.edges[0].label === 'Reviewed connection',
            undone:JSON.stringify(api.Save()) === JSON.stringify(before)};
    }""")
    assert all(edit.values()), edit
    pptx = target / "faithful.pptx"
    Export(diagram, pptx)
    ns = {"p": "http://schemas.openxmlformats.org/presentationml/2006/main",
          "a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
    with ZipFile(pptx) as deck:
        xml = ElementTree.fromstring(deck.read("ppt/slides/slide1.xml"))
    joins = xml.findall(".//p:cxnSp/p:nvCxnSpPr/p:cNvCxnSpPr", ns)
    assert len(joins) == 2 and all(join.find("a:stCxn", ns) is not None
                                   and join.find("a:endCxn", ns) is not None for join in joins)
    (target / "receipt.json").write_text(json.dumps(
        {"observations": observations, "editable": edit, "native_attached_connectors": len(joins)},
        indent=2), encoding="utf8")


def verify(destination, graphviz):
    destination.mkdir()
    with sync_playwright() as driver, driver.chromium.launch(channel="chrome", headless=True) as browser:
        page = browser.new_page(viewport={"width": 1300, "height": 870})
        native = destination / "native"
        native.mkdir()
        diagram = native_reference()
        Export(diagram, native / "source.html", mode="reader")
        page.goto((native / "source.html").resolve().as_uri())
        page.wait_for_function("document.querySelector('[data-de-mount]')?.diagramEngine?.flow")
        svg = native / "source.svg"
        svg.write_text(page.evaluate("document.querySelector('[data-de-mount]').diagramEngine.Export('svg')"),
                       encoding="utf8")
        verify_reference(page, svg, native, {("Intake", "Publish"): "bidirectional",
                                            ("Monitor", "Pager"): "directed"}, bends=2)
        if graphviz:
            external = destination / "graphviz"
            external.mkdir()
            verify_reference(page, graphviz, external, {("Archive", "Ingest"): "bidirectional",
                                                       ("Health", "Alarm"): "directed"}, bends=0)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--graphviz", type=Path, help="SVG rendered from the maintained DOT witness")
    options = parser.parse_args()
    verify(options.destination, options.graphviz)
