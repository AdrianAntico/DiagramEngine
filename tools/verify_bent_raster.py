"""Round-trip a rendered, routed infrastructure diagram through the raster reader."""

import argparse
import json
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

from diagramengine import Diagram, Edge, EdgeParams, EdgeStyleParams, Export, Node, NodeParams
from diagramengine import NodeStyleParams, Open, Port, Save, ThemeParams
from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct
from playwright.sync_api import sync_playwright


def fixture():
    def item(identity, label, x, y, ports, parent=None):
        return Node(identity, label, NodeParams(x=x, y=y, width=166, height=66,
                                               shape="rectangle", parent=parent),
                    NodeStyleParams(fill="#f5fcff", border_color="#25537a", color="#173b53",
                                    font_family="Arial", font_size=24, border_width=3, shadow=False),
                    ports=[Port(side, side=side) for side in ports])

    def link(identity, start, end, from_side, to_side, waypoints, direction="directed"):
        return Edge(identity, start, end,
                    EdgeParams=EdgeParams(routing="orthogonal", source_port=from_side,
                                          target_port=to_side, waypoints=waypoints, direction=direction,
                                          arrow_size=6),
                    EdgeStyleParams=EdgeStyleParams(color="#163c63", width=3))

    nodes = [
        Node("platform", "Live platform", NodeParams(x=315, y=25, width=650, height=490, shape="group"),
             NodeStyleParams(fill="#eaf4ff", color="#153e60", border_color="#245578",
                             font_size=20, border_width=3, shadow=False)),
        item("gateway", "Gateway", 20, 95, ["right"]),
        item("resolver", "Resolver", 57, 188, ["left", "right"], "platform"),
        item("replica", "Replica", 421, 82, ["left"], "platform"),
        item("monitor", "Monitor", 56, 335, ["right"], "platform"),
        item("pager", "Pager", 410, 369, ["left"], "platform"),
    ]
    edges = [
        link("requests", "gateway", "resolver", "right", "left", [(250, 128), (250, 246)]),
        link("synchronize", "resolver", "replica", "right", "left", [(643, 246), (643, 140)],
             direction="bidirectional"),
        link("alert", "monitor", "pager", "right", "left", [(620, 393), (620, 427)]),
    ]
    return Diagram(nodes, edges, id="routing-platform", title="Live platform routing",
                   ThemeParams=ThemeParams(background="#fafcff"))


def verify(destination):
    destination.mkdir()
    native = fixture()
    html = destination / "source.html"
    Export(native, html, mode="reader")
    with sync_playwright() as driver, driver.chromium.launch(channel="chrome", headless=True) as browser:
        page = browser.new_page(viewport={"width": 1140, "height": 770})
        page.goto(html.resolve().as_uri())
        page.wait_for_function("document.querySelector('[data-de-mount]')?.diagramEngine?.flow")
        svg = page.evaluate("document.querySelector('[data-de-mount]').diagramEngine.Export('svg')")
        (destination / "source.svg").write_text(svg, encoding="utf8")
        page.goto((destination / "source.svg").resolve().as_uri())
        image = destination / "source.png"
        page.locator("svg").screenshot(path=image)
        observation, proposal = observe_image(image.read_bytes())
        (destination / "grounded.json").write_text(json.dumps(proposal, indent=2), encoding="utf8")
        labels = {node["id"]: node["label"] for node in proposal["nodes"]}
        def pair(edge):
            ends = (labels[edge["source"]], labels[edge["target"]])
            return tuple(sorted(ends)) if edge["direction"] == "bidirectional" else ends

        pairs = {pair(edge): edge for edge in proposal["connections"]}
        expected = {("Gateway", "Resolver"), ("Replica", "Resolver"), ("Monitor", "Pager")}
        assert set(pairs) == expected, (labels, pairs)
        assert pairs[("Replica", "Resolver")]["direction"] == "bidirectional"
        assert all(len(edge["waypoints"]) == 2 and edge["routing"] == "orthogonal" for edge in pairs.values())
        groups = [node for node in proposal["nodes"] if node["shape"] == "group"]
        assert len(groups) == 1 and groups[0]["label"].casefold() == "live platform"
        assert {node["label"] for node in proposal["nodes"] if node.get("parent") == groups[0]["id"]} == {
            "Resolver", "Replica", "Monitor", "Pager"
        }
        diagram = reconstruct(proposal)
        saved = destination / "faithful.diagram.json"
        Save(diagram, saved)
        assert Open(saved) == diagram
        restored = destination / "faithful.html"
        Export(diagram, restored)
        page.goto(restored.resolve().as_uri())
        page.wait_for_function("document.querySelector('[data-de-mount]')?.diagramEngine?.flow")
        page.get_by_role("button", name="Fit", exact=True).click()
        page.wait_for_function("document.querySelectorAll('.react-flow__edge-path').length === 3")
        page.screenshot(path=destination / "editable-reconstruction.png", animations="disabled")
        edit = page.evaluate("""() => {
            const api = document.querySelector('[data-de-mount]').diagramEngine;
            const initial = api.Save(), flow = api.flow;
            const edge = initial.edges[0];
            const next = edge.EdgeParams.waypoints.map(([x,y]) => [x+8,y]);
            api.Update({target:edge.id, kind:'edge', EdgeParams:{...edge.EdgeParams, waypoints:next}});
            const changed = api.Save();
            const preserved = api.flow === flow && JSON.stringify(changed.nodes) === JSON.stringify(initial.nodes) &&
                JSON.stringify(changed.edges.slice(1)) === JSON.stringify(initial.edges.slice(1));
            api.Undo();
            return {preserved, edited:JSON.stringify(changed.edges[0].EdgeParams.waypoints) === JSON.stringify(next),
                undoExact:JSON.stringify(api.Save()) === JSON.stringify(initial)};
        }""")
        assert all(edit.values()), edit
    presentation = destination / "faithful.pptx"
    Export(diagram, presentation)
    ns = {"p": "http://schemas.openxmlformats.org/presentationml/2006/main",
          "a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
    with ZipFile(presentation) as deck:
        slide = ElementTree.fromstring(deck.read("ppt/slides/slide1.xml"))
    connectors = slide.findall(".//p:cxnSp", ns)
    assert len(connectors) == 3
    assert all(edge.find(".//a:stCxn", ns) is not None and edge.find(".//a:endCxn", ns) is not None
               for edge in connectors)
    (destination / "receipt.json").write_text(json.dumps(
        {"observations": observation, "browser_edit": edit, "editable_attached_connectors": len(connectors)},
        indent=2), encoding="utf8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    verify(parser.parse_args().destination)
