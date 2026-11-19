"""Verify closed-oval reconstruction from the two local Graphviz fixtures."""

import argparse
import json
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

from diagramengine import Code, Export, Open, Save
from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct
from playwright.sync_api import sync_playwright


CASES = [
    (
        {"Alarm raised": "ellipse", "Open case": "rectangle", "Assess signals": "rectangle",
         "Page primary": "rectangle", "Case assigned": "ellipse", "Record audit": "rectangle",
         "Audit retained": "ellipse"},
        {("Alarm raised", "Open case", "right", "left"),
         ("Open case", "Assess signals", "right", "left"),
         ("Assess signals", "Page primary", "right", "left"),
         ("Page primary", "Case assigned", "right", "left"),
         ("Assess signals", "Record audit", "bottom", "top")},
        {"#d9efe7", "#f0e9d8"}, 3,
    ),
    (
        {"Intake complete": "ellipse", "Check record": "rectangle", "Ready to publish": "ellipse"},
        {("Intake complete", "Check record", "bottom", "top"),
         ("Check record", "Ready to publish", "bottom", "top")},
        {"#e6edf5"}, 2,
    ),
]


def verify(page, source, output, expectation):
    expected_shapes, expected_links, expected_fills, expected_tip_contacts = expectation
    output.mkdir()
    if source.suffix.lower() == ".svg":
        page.goto(source.as_uri())
        raster = output / "reference.png"
        page.locator("svg").screenshot(path=raster)
    else:
        raster = source
    observations, proposal = observe_image(raster.read_bytes())
    by_id = {node["id"]: node["label"] for node in proposal["nodes"]}
    shapes = {node["label"]: node["shape"] for node in proposal["nodes"]}
    assert len(by_id) == len(expected_shapes) and shapes == expected_shapes, shapes
    assert {node["fill"] for node in proposal["nodes"] if node["shape"] == "ellipse"} == expected_fills
    links = set()
    for edge in proposal["connections"]:
        assert edge["direction"] == "directed" and edge["routing"] == "straight"
        source, target = (by_id[edge[field]] for field in ("source", "target"))
        anchors = [edge["source_anchor"], edge["target_anchor"]]
        for label, anchor in zip((source, target), anchors):
            if shapes[label] == "ellipse":
                assert anchor["offset"] == 0.5
        links.add((source, target, anchors[0]["side"], anchors[1]["side"]))
    assert len(proposal["connections"]) == len(expected_links) and links == expected_links, links
    tip_contacts = [stroke["tip_contact"] for stroke in observations["strokes"] if "tip_contact" in stroke]
    assert len(tip_contacts) == expected_tip_contacts
    assert all(contact["end"] == "end" and contact["pixels"] == 1 for contact in tip_contacts)
    assert sum("antialiased contact" in edge.get("uncertainty", "") for edge in proposal["connections"]) == len(tip_contacts)
    headless = [s for s in observations["strokes"] if s["proposal_connection"] is None]
    assert len(headless) == (1 if expected_tip_contacts == 3 else 0)

    diagram = reconstruct(proposal, "faithful")
    preview = output / "native.json"
    Save(diagram, preview)
    assert Open(preview) == diagram
    code = Code(diagram)
    namespace = {}
    exec(code, namespace)
    assert namespace["diagram"] == diagram
    (output / "native.py").write_text(code, encoding="utf-8")
    (output / "native.R").write_text(Code(diagram, language="r"), encoding="utf-8")

    visual = output / "editable.html"
    Export(diagram, visual)
    page.goto(visual.as_uri())
    page.wait_for_function("document.querySelector('[data-de-mount]')?.diagramEngine?.flow")
    page.get_by_role("button", name="Fit", exact=True).click()
    assert page.locator(".react-flow__node").count() == len(expected_shapes)
    for label in expected_shapes:
        assert page.locator(".react-flow__node").filter(has_text=label).is_visible()
    assert page.locator(".react-flow__edge-path").count() == len(links)
    page.screenshot(path=output / "editable.png", animations="disabled")
    browser = page.evaluate("""() => {
        const api = document.querySelector('[data-de-mount]').diagramEngine;
        const before = api.Save(), flow = api.flow;
        const selection = before.nodes.find(node => node.NodeParams.shape === 'ellipse');
        api.Update({target:selection.id, kind:'node', label:'Reviewed checkpoint'});
        const after = api.Save();
        api.Undo();
        return {retained: api.flow === flow, edited: after.nodes.some(node =>
            node.id === selection.id && node.label === 'Reviewed checkpoint' &&
            node.NodeParams.shape === 'ellipse'), attachmentsExact:
            JSON.stringify(after.edges) === JSON.stringify(before.edges),
            undo: JSON.stringify(api.Save()) === JSON.stringify(before)};
    }""")
    assert all(browser.values()), browser

    slide = output / "native.pptx"
    Export(diagram, slide)
    ns = {"p": "http://schemas.openxmlformats.org/presentationml/2006/main",
          "a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
    with ZipFile(slide) as package:
        xml = ElementTree.fromstring(package.read("ppt/slides/slide1.xml"))
    ovals = xml.findall(".//p:sp/p:spPr/a:prstGeom[@prst='ellipse']", ns)
    assert len(ovals) == sum(shape == "ellipse" for shape in expected_shapes.values())
    joints = xml.findall(".//p:cxnSp/p:nvCxnSpPr/p:cNvCxnSpPr", ns)
    assert len(joints) == len(links)
    assert all(j.find("a:stCxn", ns) is not None and j.find("a:endCxn", ns) is not None for j in joints)
    (output / "receipt.json").write_text(json.dumps({
        "evidence": observations, "shapes": shapes, "links": sorted(links), "browser": browser,
        "nativePptxOvals": len(ovals), "nativePptxAttachments": len(joints), "nativePythonReplay": True,
        "observedTipContacts": len(tip_contacts), "withheldHeadless": len(headless),
    }, indent=2), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("incident_triage", type=Path)
    parser.add_argument("audit_publish", type=Path)
    args = parser.parse_args()
    args.output.mkdir()
    with sync_playwright() as playwright, playwright.chromium.launch(channel="chrome", headless=True) as browser:
        tab = browser.new_page(viewport={"width": 1660, "height": 980})
        for reference, expected in zip((args.incident_triage, args.audit_publish), CASES):
            verify(tab, reference.resolve(), args.output.resolve() / reference.stem, expected)
