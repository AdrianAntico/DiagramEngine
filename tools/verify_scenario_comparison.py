"""Verify pinned scenario comparison on the installed DiagramEngine reader."""

import argparse
import json
from pathlib import Path
from runpy import run_path

from playwright.sync_api import expect, sync_playwright


def verify_saved_transport_runs(browser, folder):
    example = Path(__file__).resolve().parents[1] / "examples" / "transport-exception.py"
    run_path(str(example))["write_example"](folder)
    trace_path = folder / "current-trace.json"
    comparison_path = folder / "saved-comparison.json"
    href = (folder / "release.html").resolve().as_uri()
    expected = json.loads((folder / "traces.json").read_text(encoding="utf-8"))

    with browser.new_context(viewport={"width": 1480, "height": 900}, accept_downloads=True) as context:
        page = context.new_page()
        page.goto(href)
        page.get_by_role("button", name="Trace workflow").press("Enter")
        dialog = page.get_by_role("dialog", name="Trace workflow")
        durations = dialog.locator(".de-scenario-durations")
        durations.locator("summary").click()
        for task_id, ms in (("records", 4800), ("road", 2100), ("rail", 6800), ("issue", 900)):
            dialog.get_by_role("combobox", name="Task", exact=True).select_option(task_id)
            dialog.get_by_label("Duration (ms)").fill(str(ms))
            dialog.get_by_role("button", name="Set duration").press("Enter")
        durations.locator("summary").click()
        advance = dialog.get_by_role("button", name="Continue trace")
        for action, route in (("Run trace", "Road"), ("Restart trace", "Rail")):
            dialog.get_by_role("button", name=action, exact=True).press("Enter")
            dialog.get_by_role("checkbox", name="Records", exact=False).check()
            dialog.get_by_role("checkbox", name="Carrier", exact=False).check()
            advance.press("Enter")
            dialog.get_by_role("radio", name=route, exact=False).check()
            advance.press("Enter")
            expect(dialog.locator(".de-scenario-metrics")).to_contain_text("Completed")
            if route == "Road":
                dialog.get_by_role("button", name="Pin current run as baseline").press("Enter")
        with page.expect_download() as file:
            dialog.get_by_role("button", name="Download trace").press("Enter")
        file.value.save_as(trace_path)
        with page.expect_download() as file:
            dialog.get_by_role("button", name="Download comparison").press("Enter")
        file.value.save_as(comparison_path)
    saved = json.loads(comparison_path.read_text(encoding="utf-8"))
    assert saved["baseline"]["result"] == expected["road"]
    assert saved["current"]["result"] == expected["rail"]
    assert json.loads(trace_path.read_text(encoding="utf-8")) == saved["current"]

    with browser.new_context(viewport={"width": 390, "height": 820}, accept_downloads=True) as context:
        page = context.new_page()
        page.goto(href)
        page.get_by_role("button", name="Trace workflow").press("Enter")
        page.evaluate("""() => {
          const api=document.querySelector('[data-de-mount]').diagramEngine;
          window.replayed={api,flow:api.flow,before:api.Inspect()};
        }""")
        dialog = page.get_by_role("dialog", name="Trace workflow")
        dialog.get_by_text("Replay saved results", exact=True).press("Enter")
        load = dialog.get_by_label("Load trace or comparison")
        load.set_input_files(trace_path)
        expect(dialog).to_contain_text("The saved trace reproduced on this process.")
        expect(dialog.locator(".de-scenario-metrics")).to_contain_text("7700 ms")
        load.set_input_files(comparison_path)
        expect(dialog).to_contain_text("Both saved traces reproduced on this process.")
        outcome = dialog.get_by_role("table", name="Completed run comparison")
        elapsed = outcome.get_by_role("row").filter(has_text="Elapsed (ms)")
        assert elapsed.get_by_role("cell").all_text_contents() == ["5700", "7700", "+2000"]
        assert dialog.locator(".de-scenario-content").evaluate("el => el.scrollWidth <= el.clientWidth + 1")
        outcome.scroll_into_view_if_needed()
        page.screenshot(path=folder / "replayed-comparison.png", animations="disabled")
        saved["current"]["result"]["elapsed_ms"] += 1
        load.set_input_files({"name": "altered.json", "mimeType": "application/json",
                              "buffer": json.dumps(saved).encode("utf-8")})
        expect(dialog.get_by_role("alert")).to_contain_text("saved trace differs")
        assert elapsed.get_by_role("cell").all_text_contents() == ["5700", "7700", "+2000"]
        saved["diagram_id"] = "another-process"
        load.set_input_files({"name": "unrelated.json", "mimeType": "application/json",
                              "buffer": json.dumps(saved).encode("utf-8")})
        expect(dialog.get_by_role("alert")).to_contain_text("belongs to another process")
        assert page.evaluate("""() => {
          const {api,flow,before}=window.replayed, after=api.Inspect();
          return api.flow===flow && before.revision===after.revision &&
            JSON.stringify(before.document)===JSON.stringify(after.document) &&
            JSON.stringify(before.history)===JSON.stringify(after.history) &&
            JSON.stringify(before.selection)===JSON.stringify(after.selection) &&
            Object.is(after.document.metadata.observations.reference_offset,-0);
        }""")
    print("Fresh reader replayed one trace and both nested-exclusive scenarios, preserving the native revision.")


def verify(folder):
    example = Path(__file__).resolve().parents[1] / "examples" / "commissioning-release.py"
    run_path(str(example))["write_example"](folder)
    expected = json.loads((folder / "traces.json").read_text(encoding="utf8"))
    with sync_playwright() as driver, driver.chromium.launch(channel="chrome", headless=True) as browser:
        page = browser.new_page(viewport={"width": 1480, "height": 900}, accept_downloads=True)
        page.set_default_timeout(9000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto((folder / "release.html").resolve().as_uri())
        page.wait_for_function("document.querySelectorAll('.react-flow__edge-path').length === 11")
        page.get_by_role("button", name="Fit", exact=True).click()
        page.evaluate("""() => {
            const api = document.querySelector('[data-de-mount]').diagramEngine;
            api.Select(['current']);
            window.compared = {api,flow:api.flow,before:api.Inspect()};
        }""")
        page.get_by_role("button", name="Trace workflow").click()
        dialog = page.get_by_role("dialog", name="Trace workflow")
        durations = dialog.locator(".de-scenario-durations")
        task = dialog.get_by_role("combobox", name="Task", exact=True)
        milliseconds = dialog.get_by_label("Duration (ms)")
        store_time = dialog.get_by_role("button", name="Set duration")

        def set_time(identity, value):
            task.select_option(identity)
            milliseconds.fill(str(value))
            store_time.press("Enter")

        def trace(button, choice):
            dialog.get_by_role("button", name=button, exact=True).press("Enter")
            dialog.get_by_role("checkbox", name=choice, exact=False).check()
            dialog.get_by_role("button", name="Continue trace").press("Enter")
            expect(dialog.locator(".de-scenario-metrics")).to_contain_text("Completed")

        durations.locator("summary").click()
        for identity, value in (("configuration", 4000), ("current", 2500), ("interlock", 6500), ("witness", 1000)):
            set_time(identity, value)
        durations.locator("summary").click()
        trace("Run trace", "Configuration records")
        pin = dialog.get_by_role("button", name="Pin current run as baseline")
        pin.press("Enter")
        expect(pin).to_have_attribute("aria-pressed", "true")
        expect(pin).to_be_focused()
        trace("Restart trace", "Bench checks")
        comparison = dialog.get_by_role("table", name="Completed run comparison")
        elapsed = comparison.get_by_role("row").filter(has_text="Elapsed (ms)")
        assert elapsed.get_by_role("cell").all_text_contents() == ["5000", "7500", "+2500"]
        with page.expect_download() as download:
            dialog.get_by_role("button", name="Download comparison").press("Enter")
        assert download.value.suggested_filename == "bpmn-comparison.json"
        path = folder / "comparison.json"
        download.value.save_as(path)
        report = json.loads(path.read_text(encoding="utf8"))
        assert report["format"] == "DiagramEngineBpmnComparison"
        assert report["version"] == 1 and report["diagram_id"] == "commissioning-release"
        assert report["baseline"]["result"] == expected["configuration"]
        assert report["current"]["result"] == expected["bench"]

        dialog.get_by_text("Supplied input differences (1)", exact=True).click()
        expect(dialog.get_by_role("table", name="Supplied input differences")).to_contain_text("configuration-evidence")
        expect(dialog.get_by_role("table", name="Supplied input differences")).to_contain_text("bench-evidence")
        page.screenshot(path=folder / "comparison-desktop.png", animations="disabled")
        dialog.get_by_role("button", name="Close", exact=True).press("Enter")
        page.get_by_role("button", name="Trace workflow").press("Enter")
        expect(comparison).to_be_visible()

        durations.locator("summary").click()
        set_time("interlock", 8500)
        durations.locator("summary").click()
        trace("Run trace", "Bench checks")
        assert elapsed.get_by_role("cell").all_text_contents() == ["5000", "9500", "+4500"]
        dialog.get_by_text("Supplied input differences (2)", exact=True).click()
        expect(dialog.get_by_role("table", name="Supplied input differences")).to_contain_text("8500 ms")
        page.set_viewport_size({"width": 390, "height": 820})
        comparison.scroll_into_view_if_needed()
        assert dialog.locator(".de-scenario-content").evaluate("el => el.scrollWidth <= el.clientWidth + 1")
        page.screenshot(path=folder / "comparison-narrow.png", animations="disabled")
        assert page.evaluate("""() => {
            const {api,flow,before}=window.compared, after=api.Inspect();
            return api.flow===flow && before.revision===after.revision &&
                JSON.stringify(before.document)===JSON.stringify(after.document) &&
                JSON.stringify(before.history)===JSON.stringify(after.history) &&
                JSON.stringify(before.selection)===JSON.stringify(after.selection) &&
                Object.is(after.document.metadata.observations.reference_offset,-0);
        }""")
        page.evaluate("window.compared.api.Update({target:'witness',label:'Record output witness'})")
        expect(dialog.get_by_text("The process changed.", exact=False)).to_be_visible()
        expect(comparison).to_have_count(0)
        dialog.get_by_role("button", name="Start new scenario").press("Enter")
        expect(dialog.get_by_role("button", name="Clear baseline")).to_have_count(0)
        assert not errors, errors
        page.close()
        verify_saved_transport_runs(browser, folder / "transport")

    print("Installed browser compared three declared runs, saved both exact traces, and invalidated "
          "the baseline after a native source edit. Desktop and 390 px reader passed.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    verify(parser.parse_args().destination)
