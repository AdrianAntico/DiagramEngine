"""Verify installed DiagramEngine against frozen, externally authored flowcharts."""

import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

from diagramengine import Code, Export, Open, Save
from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct
from playwright.sync_api import sync_playwright


LAMP_LABELS = {
    "Lamp doesn't work": "roundrect", "Lamp plugged in?": "diamond", "Plug in lamp": "roundrect",
    "Bulb burned out?": "diamond", "Replace bulb": "roundrect", "Buy new lamp": "roundrect",
}
LAMP_LINKS = {
    ("Lamp doesn't work", "Lamp plugged in?", "", "bottom", "top"),
    ("Lamp plugged in?", "Plug in lamp", "No", "right", "left"),
    ("Lamp plugged in?", "Bulb burned out?", "Yes", "bottom", "top"),
    ("Bulb burned out?", "Replace bulb", "Yes", "right", "left"),
    ("Bulb burned out?", "Buy new lamp", "No", "bottom", "top"),
}
CONSENSUS_LABELS = {
    "Discussion": "rectangle", "Proposal": "rectangle", "Test for Consensus": "rectangle",
    "No": "diamond", "Yes": "diamond", "Modification to Proposal": "rectangle",
    "Concerns Raised": "rectangle", "Stand Aside": "rectangle", "Consensus Achieved": "rectangle",
    "Block": "rectangle", "Action Points": "rectangle",
}


def normalize(value):
    return " ".join(value.split())


def verify_artifacts(page, diagram, prefix, relationships, diamonds=2, capsules=0):
    doc = prefix.with_suffix(".json")
    Save(diagram, doc)
    assert Open(doc) == diagram
    namespace = {}
    python_code = Code(diagram)
    exec(python_code, namespace)
    assert namespace["diagram"] == diagram
    prefix.with_suffix(".py").write_text(python_code, encoding="utf-8")
    prefix.with_suffix(".R").write_text(Code(diagram, language="r"), encoding="utf-8")
    visual = prefix.with_suffix(".html")
    Export(diagram, visual)
    page.goto(visual.as_uri())
    page.wait_for_function("document.querySelector('[data-de-mount]')?.diagramEngine?.flow")
    page.get_by_role("button", name="Fit", exact=True).click()
    assert page.locator(".react-flow__node").count() == len(diagram["nodes"])
    assert page.locator(".react-flow__edge-path").count() == relationships
    clipped = page.locator(".de-node-label").evaluate_all("""labels => labels.filter(label =>
        label.scrollHeight > label.clientHeight + 1 || label.scrollWidth > label.clientWidth + 1
    ).map(label => label.textContent)""")
    assert not clipped, clipped
    for label in ("Yes", "No") if relationships else ():
        assert page.locator(".react-flow__edgelabel-renderer").get_by_text(label, exact=True).count() == 2
    page.screenshot(path=prefix.with_suffix(".png"), animations="disabled")
    edited = page.evaluate("""() => {
        const api = document.querySelector('[data-de-mount]').diagramEngine;
        const flow = api.flow, before = api.Save();
        const target = before.nodes.find(x => x.NodeParams.shape === 'diamond');
        api.Update({target:target.id, kind:'node', label:'Reviewed decision'});
        const after = api.Save();
        api.Undo();
        return api.flow === flow && after.nodes.some(x => x.id === target.id &&
            x.label === 'Reviewed decision' && x.NodeParams.shape === 'diamond') &&
            JSON.stringify(after.edges) === JSON.stringify(before.edges) &&
            JSON.stringify(api.Save()) === JSON.stringify(before);
    }""")
    assert edited
    if capsules:
        first = next(node for node in diagram["nodes"] if node["NodeParams"]["shape"] == "polygon")
        original_label = first["label"]
        replacement = "Start" if original_label == "Sta rt" else "Reviewed start"
        canvas = page.locator(".react-flow")
        # Use the actual editor before comparing the full native revision.
        page.evaluate("""() => {
            const api = document.querySelector('[data-de-mount]').diagramEngine;
            window.capsuleWitness = {before:api.Save(),flow:api.flow};
        }""")
        canvas.get_by_text(original_label, exact=True).dblclick()
        dialog = page.get_by_role("dialog", name="Edit node label")
        dialog.get_by_role("textbox", name="Direct label").fill(replacement)
        dialog.get_by_role("button", name="Save label", exact=True).click()
        assert canvas.get_by_text(replacement, exact=True).is_visible()
        assert page.evaluate("""({id,label}) => {
            const api = document.querySelector('[data-de-mount]').diagramEngine;
            const expected = structuredClone(window.capsuleWitness.before);
            expected.nodes.find(n => n.id === id).label = label;
            return api.flow === window.capsuleWitness.flow && JSON.stringify(api.Save()) === JSON.stringify(expected);
        }""", {"id": first["id"], "label": replacement})
        page.screenshot(path=prefix.with_name(prefix.name + "-capsule-edit.png"), animations="disabled")
        page.get_by_role("button", name="Undo", exact=True).click()
        assert canvas.get_by_text(original_label, exact=True).is_visible()
        assert page.evaluate("""() => JSON.stringify(document.querySelector('[data-de-mount]').diagramEngine.Save())
            === JSON.stringify(window.capsuleWitness.before)""")
    slide = prefix.with_suffix(".pptx")
    Export(diagram, slide)
    namespaces = {"p": "http://schemas.openxmlformats.org/presentationml/2006/main",
                  "a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
    with ZipFile(slide) as package:
        xml = ElementTree.fromstring(package.read("ppt/slides/slide1.xml"))
    connectors = xml.findall(".//p:cxnSp/p:nvCxnSpPr/p:cNvCxnSpPr", namespaces)
    shapes = {node.get("id") for node in xml.findall(".//p:sp/p:nvSpPr/p:cNvPr", namespaces)}
    assert len(connectors) == relationships and all(
        all(joint.find(side, namespaces) is not None and joint.find(side, namespaces).get("id") in shapes
            for side in ("a:stCxn", "a:endCxn")) for joint in connectors
    )
    assert len(xml.findall(".//p:sp/p:spPr/a:prstGeom[@prst='diamond']", namespaces)) == diamonds
    if capsules:
        custom = xml.findall(".//p:sp/p:spPr/a:custGeom/a:pathLst/a:path", namespaces)
        assert sum(len(path.findall("a:lnTo", namespaces)) == 49 for path in custom) == capsules


def verify(page, path, output, expected_digest, expected_labels, expected_links):
    output.mkdir()
    data = path.read_bytes()
    assert sha256(data).hexdigest() == expected_digest
    observations, proposal = observe_image(data)
    labels = {node["id"]: normalize(node["label"]) for node in proposal["nodes"]}
    actual_shapes = {labels[node["id"]]: node["shape"] for node in proposal["nodes"]}
    assert len(actual_shapes) == len(proposal["nodes"])
    assert {label.lower(): shape for label, shape in actual_shapes.items()} == {
        label.lower(): shape for label, shape in expected_labels.items()
    }, actual_shapes
    actual_links = {(labels[edge["source"]], labels[edge["target"]], edge.get("label", ""),
                     edge["source_anchor"]["side"], edge["target_anchor"]["side"])
                    for edge in proposal["connections"] if edge["direction"] == "directed"}
    assert len(proposal["connections"]) == len(expected_links) and actual_links == expected_links, actual_links
    assert sum("hollow_head" in stroke for stroke in observations["strokes"]) == len(expected_links)
    assert sum("branch_label" in stroke for stroke in observations["strokes"]) == (4 if expected_links else 0)
    for variant in ("faithful", "redesign"):
        native = reconstruct(proposal, variant)
        if variant == "redesign":
            geometry = {node["id"]: node["NodeParams"] for node in native["nodes"]}
            assert all(geometry[edge["source"]]["x"] + geometry[edge["source"]]["width"]
                       < geometry[edge["target"]]["x"] for edge in native["edges"])
        verify_artifacts(page, native, output / variant, len(expected_links))
    (output / "receipt.json").write_text(json.dumps({
        "reference": observations["reference"], "exact_labels": sum(label in expected_labels for label in labels.values()),
        "recovered_shapes": actual_shapes, "recovered_connections": sorted(actual_links),
        "observations": observations, "browser_retained_edit_and_undo": True, "exact_native_reconstruction": True,
    }, indent=2), encoding="utf-8")


def verify_content_decision(page, path, output):
    output.mkdir()
    data = path.read_bytes()
    digest = "21222feab5dfa686fe1b538c9f3f2827079d1056158dfeec66b14a23ab97670e"
    assert sha256(data).hexdigest() == digest
    observations, proposal = observe_image(data)
    capsules = [node for node in proposal["nodes"] if node["shape"] == "polygon"]
    assert len(capsules) == 2
    first_label = normalize(capsules[0]["label"])
    assert first_label in {"Start", "Sta rt"}
    shapes = Counter((node["shape"], normalize(node["label"])) for node in proposal["nodes"])
    assert shapes == {
        ("polygon", first_label): 1,
        ("diamond", "Is the content relevant, due and the best available?"): 1,
        ("diamond", "Is the content offensive?"): 2,
        ("rectangle", "Remove the content"): 1,
        ("rectangle", "Keep the content"): 1,
        ("polygon", "End"): 1,
    }, shapes
    assert all(node["fill"] == "#cfe7e5" and node["border_width"] == 0
               for node in proposal["nodes"] if node["shape"] == "diamond")
    observed = {record["id"]: record for record in observations["regions"]}
    for capsule in capsules:
        assert capsule["fill"] == "#cfe7e5" and capsule["border_width"] == 0
        assert len(capsule["vertices"]) == 50
        assert observed[capsule["id"]]["vertices"] == capsule["vertices"]
    assert capsules[0]["vertices"] != capsules[1]["vertices"]
    assert not proposal["connections"]
    for variant in ("faithful", "redesign"):
        verify_artifacts(page, reconstruct(proposal, variant), output / variant, 0, diamonds=3, capsules=2)
    (output / "receipt.json").write_text(json.dumps({
        "reference": observations["reference"], "detectedShapes": len(proposal["nodes"]),
        "exactLabels": 6 + (first_label == "Start"),
        "editableDecisions": 3, "sameLabelDistinctDecisions": 2, "detectedConnections": 0,
        "editableCapsules": [{key: node[key] for key in ("id", "label", "x", "y", "width", "height", "vertices")}
                             for node in capsules],
        "unresolvedStrokes": [stroke for stroke in observations["strokes"] if stroke["proposal_connection"] is None],
        "browserRetainedEditAndUndo": True, "exactNativeReconstruction": True,
    }, indent=2), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("lamp", type=Path)
    parser.add_argument("consensus", type=Path)
    parser.add_argument("--content", type=Path, help="The original 960-pixel Content Decision raster")
    args = parser.parse_args()
    args.output.mkdir()
    with sync_playwright() as driver, driver.chromium.launch(channel="chrome", headless=True) as browser:
        page = browser.new_page(viewport={"width": 1650, "height": 1040})
        verify(page, args.lamp, args.output.resolve() / "lamp",
               "0e081a7c01c0be3c35b19751d06e6b5a9f05cc945be1eb1cd67f3c2aefbbd2f1", LAMP_LABELS, LAMP_LINKS)
        verify(page, args.consensus, args.output.resolve() / "consensus",
               "06249c1866d322e9e84ca65f10a9f409b3e0b18e9b1c9ec03cd2ca0dc5d108c8", CONSENSUS_LABELS, set())
        if args.content:
            verify_content_decision(page, args.content, args.output.resolve() / "content")
