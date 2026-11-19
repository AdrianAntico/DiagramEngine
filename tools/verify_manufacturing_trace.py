"""Verify nested inclusive decisions through the installed native browser reader."""

import argparse
import json
from pathlib import Path
import re
from runpy import run_path
from xml.etree import ElementTree
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright


def verify(destination):
    generator = run_path(str(Path(__file__).resolve().parents[1]/"examples"/"manufacturing-release.py"))
    generator["write_example"](destination)
    scenarios = json.loads((destination/"scenario-inputs.json").read_text(encoding="utf8"))
    expected = json.loads((destination/"traces.json").read_text(encoding="utf8"))
    caption = {"batch-check":"Batch record", "sensor-check":"Sensor traces",
               "thermal-check":"Thermal", "vibration-check":"Vibration"}

    with sync_playwright() as driver, driver.chromium.launch(channel="chrome", headless=True) as browser:
        page = browser.new_page(viewport={"width":1520, "height":870}, accept_downloads=True)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.set_default_timeout(8000)
        page.goto((destination/"release.html").resolve().as_uri())
        page.wait_for_function("document.querySelectorAll('.react-flow__edge-path').length === 11")
        page.get_by_role("button", name="Fit", exact=True).click()
        page.screenshot(path=destination/"release-reader.png", animations="disabled")
        page.evaluate("""() => {
            const api = document.querySelector('[data-de-mount]').diagramEngine;
            window.releaseWitness = {api, flow:api.flow, before:api.Inspect()};
        }""")
        page.get_by_role("button", name="Trace workflow").click()
        dialog = page.get_by_role("dialog", name="Trace workflow")
        durations = dialog.locator(".de-scenario-durations")
        durations.locator("summary").click()
        for timing in scenarios["batch"]["task_times"]:
            dialog.get_by_role("combobox", name="Task", exact=True).select_option(timing["task"])
            dialog.get_by_label("Duration (ms)").fill(str(timing["milliseconds"]))
            dialog.get_by_role("button", name="Set duration").click()
        durations.locator("summary").click()
        for name, scenario in scenarios.items():
            action = "Run trace" if name=="batch" else "Restart trace"
            dialog.get_by_role("button", name=action).press("Enter")
            for choice in scenario["decisions"]:
                for selected in choice["flows"]:
                    dialog.get_by_role("checkbox",name=caption[selected],exact=False).check()
                dialog.get_by_role("button", name="Continue trace").press("Enter")
            expect(dialog.locator(".de-scenario-metrics")).to_contain_text("Completed")
            expect(dialog.locator(".de-scenario-metrics")).to_contain_text(f"{expected[name]['elapsed_ms']} ms")
            if name=="sensor":
                expect(dialog.get_by_text("Waiting at inclusive join", exact=True)).to_be_visible()
                page.screenshot(path=destination/"inclusive-timeline.png", animations="disabled")
            expect(dialog.get_by_role("cell", name=re.compile(r"^Inclusive join\b"))).to_have_count(
                sum(row["phase"]=="inclusive_join" for row in expected[name]["trace"]))
            with page.expect_download() as downloaded:
                dialog.get_by_role("button", name="Download trace").click()
            path = destination/(name+"-browser.json")
            downloaded.value.save_as(path)
            packet = json.loads(path.read_text(encoding="utf8"))
            assert packet["result"] == expected[name]
        assert not errors, errors
        assert page.evaluate("""() => {
            const {api,flow,before}=window.releaseWitness,after=api.Inspect();
            return api.flow===flow&&before.revision===after.revision&&
              JSON.stringify(before.document)===JSON.stringify(after.document)&&
              JSON.stringify(before.history)===JSON.stringify(after.history)&&
              Object.is(after.document.metadata.observations.reference_offset,-0);
        }""")

    ns={"p":"http://schemas.openxmlformats.org/presentationml/2006/main",
        "a":"http://schemas.openxmlformats.org/drawingml/2006/main"}
    with ZipFile(destination/"release.pptx") as presentation:
        xml=ElementTree.fromstring(presentation.read("ppt/slides/slide1.xml"))
    connectors=xml.findall(".//p:cxnSp", ns)
    assert len(connectors)==11 and all(edge.find(".//a:stCxn",ns) is not None and
        edge.find(".//a:endCxn",ns) is not None for edge in connectors)
    print("All three inclusive scenarios matched the native trace. Eleven native PowerPoint connectors retained both attachments.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination",type=Path)
    verify(parser.parse_args().destination)
