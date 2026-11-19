"""Verify the cutover example in installed Python and a headless Chrome reader."""

import argparse
import json
from pathlib import Path
from runpy import run_path
from xml.etree import ElementTree
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright


def use_scenario_controls(page, destination, scenarios):
    trigger = page.get_by_role("button", name="Trace workflow")
    trigger.focus()
    trigger.press("Enter")
    dialog = page.get_by_role("dialog", name="Trace workflow")
    expect(dialog.get_by_role("button", name="Close", exact=True)).to_be_focused()
    durations = dialog.locator(".de-scenario-durations")
    durations.locator("summary").click()
    task = dialog.get_by_role("combobox", name="Task", exact=True)
    milliseconds = dialog.get_by_label("Duration (ms)")
    set_duration = dialog.get_by_role("button", name="Set duration")
    times = scenarios["apply-route"]["task_times"]
    task.select_option(times[0]["task"])
    for invalid in ("1.5", "10000000000000000"):
        milliseconds.fill(invalid)
        set_duration.click()
        expect(dialog.get_by_role("alert")).to_contain_text("whole-millisecond duration")
    for item in times:
        task.select_option(item["task"])
        milliseconds.fill(str(item["milliseconds"]))
        set_duration.click()
    expect(dialog.get_by_role("alert")).to_have_count(0)
    durations.locator("summary").click()
    dialog.get_by_role("button", name="Run trace").press("Enter")
    status = dialog.get_by_role("status")
    expect(status).to_contain_text("Branch choice needed")
    expect(status).to_contain_text("8500 ms")
    expect(dialog.get_by_text("Declared default")).to_be_visible()
    expect(dialog.get_by_role("button", name="Continue trace")).to_be_disabled()
    page.screenshot(path=destination / "cutover-branch.png", animations="disabled")
    captured = {}
    for flow, caption in [("apply-route", "Proceed"), ("hold-route", "Hold")]:
        if flow == "hold-route":
            dialog.get_by_role("button", name="Restart trace").click()
        dialog.get_by_role("radio", name=caption, exact=False).check()
        dialog.get_by_role("button", name="Continue trace").press("Enter")
        expect(status).to_contain_text("Completed")
        expect(status).to_contain_text(f"{scenarios[flow]['result']['elapsed_ms']} ms")
        timer = dialog.get_by_role("row").filter(has_text="Timer elapsed")
        expect(timer).to_contain_text("6250")
        expected_join = dialog.get_by_role("row").filter(has_text="Parallel join")
        expect(expected_join.filter(has_text="8500")).to_have_count(1)
        with page.expect_download() as export:
            dialog.get_by_role("button", name="Download trace").click()
        output = destination / (flow + ".json")
        export.value.save_as(output)
        captured[flow] = json.loads(output.read_text(encoding="utf8"))
        assert captured[flow] == {
            "result": scenarios[flow]["result"],
            "scenario": {
                "start": "start",
                "decisions": scenarios[flow]["choices"],
                "task_times": times,
            },
        }
    dialog.get_by_role("button", name="Select Go? on diagram").click()
    expect(dialog).to_have_count(0)
    expect(trigger).to_be_focused()
    assert page.evaluate("""() =>
        document.querySelector('[data-de-mount]').diagramEngine.Inspect().selection.nodes
    """) == ["decision"]
    trigger.press("Enter")
    expect(status).to_contain_text("9500 ms")
    page.screenshot(path=destination / "cutover-timeline.png", animations="disabled")
    dialog.get_by_role("button", name="Close", exact=True).press("Escape")
    expect(trigger).to_be_focused()
    return captured


def verify_stale_author_dialog(browser, destination):
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.set_default_timeout(7000)
    page.goto((destination / "cutover-author.html").resolve().as_uri())
    trigger = page.get_by_role("button", name="Trace workflow")
    trigger.click()
    dialog = page.get_by_role("dialog", name="Trace workflow")
    dialog.get_by_role("button", name="Run trace").press("Enter")
    expect(dialog.get_by_role("status")).to_contain_text("Branch choice needed")
    assert dialog.evaluate("""dialog => {
        const bounds = dialog.getBoundingClientRect();
        return bounds.left >= 0 && bounds.right <= innerWidth && bounds.height <= innerHeight &&
            dialog.querySelector('.de-scenario-content').scrollWidth <=
            dialog.querySelector('.de-scenario-content').clientWidth;
    }""")
    page.screenshot(path=destination / "cutover-phone-author.png", animations="disabled")
    page.evaluate("""() => document.querySelector('[data-de-mount]').diagramEngine.Update({
        target:'decision',kind:'node',label:'Choose a rollout route'
    })""")
    expect(dialog.get_by_role("status")).to_contain_text("process changed")
    expect(dialog.get_by_role("button", name="Download trace")).to_have_count(0)
    dialog.get_by_role("button", name="Start new scenario").press("Enter")
    dialog.get_by_role("button", name="Run trace").press("Enter")
    expect(dialog.get_by_role("group", name="Choose a rollout route · visit 1")).to_be_visible()
    page.close()


def verify_multiple_starts(browser, destination):
    from diagramengine import Diagram, Edge, Export, Node, NodeContentParams

    long_path = ["review-" + str(number) for number in range(1, 14)]
    kinds = {
        "primary": "bpmn-start", "secondary": "bpmn-start",
        "checks": "bpmn-inclusive-gateway", "complete": "bpmn-end", "notify": "bpmn-end",
        **dict.fromkeys(long_path, "bpmn-task"),
    }
    path = [*long_path, "complete"]
    document = Diagram(
        [Node(node, NodeContentParams=NodeContentParams(kind=kind)) for node, kind in kinds.items()],
        [Edge("primary-flow", "primary", "checks"), Edge("secondary-flow", "secondary", "notify"),
         Edge("Review", "checks", long_path[0]), Edge("Notify", "checks", "notify"),
         *(Edge("continue-" + str(index), source, target)
           for index, (source, target) in enumerate(zip(path, path[1:])))],
        id="parallel-review-and-notify", title="Review and notify",
    )
    file = destination / "multiple-starts.html"
    Export(document, file, mode="reader")
    page = browser.new_page(viewport={"width": 900, "height": 820})
    page.set_default_timeout(7000)
    page.goto(file.resolve().as_uri())
    page.get_by_role("button", name="Trace workflow").press("Enter")
    dialog = page.get_by_role("dialog", name="Trace workflow")
    start = dialog.get_by_role("combobox", name="Start event", exact=True)
    expect(dialog.get_by_role("button", name="Run trace")).to_be_disabled()
    start.select_option("secondary")
    dialog.get_by_role("button", name="Run trace").press("Enter")
    expect(dialog.get_by_role("status")).to_contain_text("Completed")
    expect(dialog.locator("tbody tr")).to_have_count(2)
    start.select_option("primary")
    dialog.get_by_role("button", name="Run trace").press("Enter")
    dialog.get_by_role("checkbox", name="Notify", exact=False).check()
    dialog.get_by_role("checkbox", name="Review", exact=False).check()
    dialog.get_by_role("button", name="Continue trace").press("Enter")
    expect(dialog.locator(".de-scenario-metrics")).to_contain_text("Completed")
    expect(dialog.locator("tbody tr")).to_have_count(25)
    dialog.get_by_role("button", name="Next", exact=True).press("Enter")
    expect(dialog.locator("tbody tr")).to_have_count(5)
    expect(dialog.get_by_role("navigation", name="Timeline pages")).to_contain_text("Events 26–30 of 30")
    page.close()


def verify(destination):
    example = run_path(str(Path(__file__).resolve().parents[1] / "examples" / "infrastructure-cutover.py"))
    example["write_example"](destination)
    from diagramengine import Export
    Export(example["infrastructure_cutover"](), destination / "cutover-author.html", mode="author")
    scenarios = json.loads((destination / "scenarios.json").read_text(encoding="utf8"))
    with sync_playwright() as driver, driver.chromium.launch(channel="chrome", headless=True) as browser:
        page = browser.new_page(viewport={"width": 1520, "height": 870}, accept_downloads=True)
        page.set_default_timeout(7000)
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
        page.evaluate("""() => {
            const component = document.querySelector('[data-de-mount]').diagramEngine;
            window.scenarioBaseline = {component, flow:component.flow, state:component.Inspect()};
        }""")
        controls = use_scenario_controls(page, destination, scenarios)
        retained = page.evaluate("""() => {
            const {component,flow,state} = window.scenarioBaseline;
            const after = component.Inspect();
            return component.flow === flow && after.revision === state.revision &&
                JSON.stringify(after.history) === JSON.stringify(state.history) &&
                JSON.stringify(after.document) === JSON.stringify(state.document) &&
                Object.is(after.document.metadata.observations.offset,-0);
        }""")
        assert retained and not errors, errors
        verify_stale_author_dialog(browser, destination)
        verify_multiple_starts(browser, destination)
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
        json.dumps({**result, "controls": controls, "control_document_retained": retained,
                    "narrow_author_and_stale_reset": True, "multiple_starts_inclusive_split_pagination": True,
                    "editable_connectors": len(connectors), "editable_labels": labels},
                   indent=2) + "\n", encoding="utf8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    verify(parser.parse_args().destination)
