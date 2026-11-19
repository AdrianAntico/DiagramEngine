"""Verify the cutover example in installed Python and a headless Chrome reader."""

import argparse
import json
from pathlib import Path
from runpy import run_path
from xml.etree import ElementTree
from zipfile import ZipFile

from playwright.sync_api import sync_playwright


def verify(destination):
    example = run_path(str(Path(__file__).resolve().parents[1] / "examples" / "infrastructure-cutover.py"))
    example["write_example"](destination)
    scenarios = json.loads((destination / "scenarios.json").read_text(encoding="utf8"))
    with sync_playwright() as driver, driver.chromium.launch(channel="chrome", headless=True) as browser:
        page = browser.new_page(viewport={"width": 1520, "height": 870})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto((destination / "cutover.html").resolve().as_uri())
        page.wait_for_function("document.querySelector('[data-de-mount]')?.diagramEngine?.flow")
        page.wait_for_function("document.querySelectorAll('.react-flow__edge-path').length === 12")
        page.get_by_role("button", name="Fit", exact=True).click()
        page.screenshot(path=destination / "cutover-reader.png", animations="disabled")
        result = page.evaluate("""scenarios => {
            const component = document.querySelector('[data-de-mount]').diagramEngine;
            const before = component.Inspect();
            const original = component.Save();
            const engine = component.flow;
            const results = Object.fromEntries(Object.entries(scenarios).map(([name, scenario]) =>
                [name, component.TraceBpmn({decisions: scenario.choices, task_times: scenario.task_times})]));
            const after = component.Inspect();
            const saved = component.Save();
            return {results, unchanged: before.revision === after.revision &&
                JSON.stringify(before.selection) === JSON.stringify(after.selection) &&
                JSON.stringify(original) === JSON.stringify(saved) &&
                Object.is(saved.metadata.observations.offset, -0) &&
                saved.metadata.observations.next === 1.0000000000000002 && component.flow === engine};
        }""", scenarios)
        assert result["unchanged"] and not errors, errors
        assert result["results"] == {key: spec["result"] for key, spec in scenarios.items()}
    ns = {"p": "http://schemas.openxmlformats.org/presentationml/2006/main",
          "a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
    with ZipFile(destination / "cutover.pptx") as presentation:
        slide = ElementTree.fromstring(presentation.read("ppt/slides/slide1.xml"))
    connectors = slide.findall(".//p:cxnSp", ns)
    assert len(connectors) == 12
    assert all(edge.find(".//a:stCxn", ns) is not None and edge.find(".//a:endCxn", ns) is not None
               for edge in connectors)
    labels = [item.text for item in slide.findall(".//a:t", ns)]
    assert {"Review approval", "Apply cutover", "Retain current state"} <= set(labels)
    (destination / "browser-receipt.json").write_text(
        json.dumps({**result, "editable_connectors": len(connectors), "editable_labels": labels},
                   indent=2) + "\n", encoding="utf8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    verify(parser.parse_args().destination)
