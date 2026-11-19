"""Verify the dark release-observability Graphviz reference in installed DiagramEngine."""

import argparse
import json
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

from diagramengine import Code, Export, Open, Save
from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct
from playwright.sync_api import sync_playwright


LABELS = {"Event intake", "Delivery queue", "Schema catalog", "Release registry",
          "Audit ledger", "Review desk", "Retention vault"}
LINKS = {
    ("Event intake", "Delivery queue"), ("Delivery queue", "Schema catalog"),
    ("Schema catalog", "Release registry"), ("Delivery queue", "Audit ledger"),
    ("Audit ledger", "Review desk"), ("Review desk", "Retention vault"),
}


def verify(page, source, target):
    target.mkdir()
    if source.suffix.lower() == ".svg":
        page.goto(source.as_uri())
        reference = target / "reference.png"
        page.locator("svg").screenshot(path=reference)
    else:
        reference = source
    evidence, proposal = observe_image(reference.read_bytes())
    labels = {node["id"]: node["label"] for node in proposal["nodes"]}
    assert len(labels) == len(LABELS) and set(labels.values()) == LABELS, labels
    connections = proposal["connections"]
    assert len(connections) == len(LINKS), connections
    assert {(labels[edge["source"]], labels[edge["target"]]) for edge in connections} == LINKS
    for edge in connections:
        assert edge["direction"] == "directed" and edge["routing"] == "straight"
        expected = ("bottom", "top") if labels[edge["target"]] == "Audit ledger" else ("right", "left")
        assert (edge["source_anchor"]["side"], edge["target_anchor"]["side"]) == expected
    assert evidence["analysis"]["polarity"] == "light_on_dark"
    assert sum("arrowhead_lengths" in stroke for stroke in evidence["strokes"]) == len(LINKS)
    assert sum(stroke["proposal_connection"] is None for stroke in evidence["strokes"]) == 1
    if evidence["reference"]["format"] == "PNG":
        assert proposal["background"] == "#101722"
        assert {node["fill"] for node in proposal["nodes"]} == {"#1b2b40"}
        assert {edge["color"] for edge in connections} == {"#5ee4da", "#ffca80"}

    faithful, redesign = (reconstruct(proposal, mode=mode) for mode in ("faithful", "redesign"))
    for name, diagram in (("faithful", faithful), ("redesign", redesign)):
        path = target / (name + ".diagram.json")
        Save(diagram, path)
        assert Open(path) == diagram
        result = {}
        code = Code(diagram)
        exec(code, result)
        assert result["diagram"] == diagram
        (target / (name + ".R")).write_text(Code(diagram, language="r"), encoding="utf-8")
    identities = lambda diagram: [(edge["id"], edge["source"], edge["target"]) for edge in diagram["edges"]]
    assert identities(faithful) == identities(redesign)
    html = target / "editable.html"
    Export(faithful, html)
    page.goto(html.as_uri())
    page.wait_for_function("document.querySelector('[data-de-mount]')?.diagramEngine?.flow")
    page.get_by_role("button", name="Fit", exact=True).click()
    assert page.locator(".react-flow__edge-path").count() == len(LINKS)
    page.screenshot(path=target / "editable.png", animations="disabled")
    verified = page.evaluate("""() => {
        const api = document.querySelector('[data-de-mount]').diagramEngine;
        const before = api.Save(), flow = api.flow;
        api.Update({target:before.nodes[0].id, kind:"node", label:"Reviewed intake"});
        const after = api.Save();
        api.Undo();
        return {retained: api.flow === flow, changed: after.nodes[0].label === "Reviewed intake",
            attachmentsExact: JSON.stringify(after.edges) === JSON.stringify(before.edges),
            undone: JSON.stringify(api.Save()) === JSON.stringify(before)};
    }""")
    assert all(verified.values()), verified
    pptx = target / "faithful.pptx"
    Export(faithful, pptx)
    ns = {"p": "http://schemas.openxmlformats.org/presentationml/2006/main",
          "a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
    with ZipFile(pptx) as package:
        slide = ElementTree.fromstring(package.read("ppt/slides/slide1.xml"))
    joins = slide.findall(".//p:cxnSp/p:nvCxnSpPr/p:cNvCxnSpPr", ns)
    assert len(joins) == len(LINKS)
    assert all(join.find("a:stCxn", ns) is not None and join.find("a:endCxn", ns) is not None for join in joins)
    (target / "receipt.json").write_text(json.dumps({
        "evidence": evidence, "native_pptx_attachments": len(joins), "links": sorted(LINKS),
        "editable": verified,
    }, indent=2), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    parser.add_argument("references", nargs="+", type=Path,
                        help="Graphviz SVG or raster generated from the maintained DOT fixture")
    args = parser.parse_args()
    args.destination.mkdir()
    with sync_playwright() as playwright, playwright.chromium.launch(channel="chrome", headless=True) as browser:
        page = browser.new_page(viewport={"width": 2100, "height": 1030})
        for reference in args.references:
            verify(page, reference.resolve(), (args.destination / reference.stem).resolve())
