"""Exercise native motion authoring in the installed browser runtime."""

import argparse
from pathlib import Path

from diagramengine import Diagram, Edge, Export, Node
from playwright.sync_api import sync_playwright


def check(folder, channel):
    if folder.exists():
        raise ValueError("Choose a new evidence directory")
    folder.mkdir()
    diagram = Diagram([Node(1, "Numeric identity"), Node("1", "String identity")], [Edge("flow", 1, "1")])
    html = folder / "motion-authoring.html"
    Export(diagram, html)
    with sync_playwright() as playwright, playwright.chromium.launch(headless=True, channel=channel) as browser:
        page = browser.new_page(viewport={"width": 1200, "height": 840})
        page.set_default_timeout(8000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(html.as_uri())
        mount = page.locator("[data-de-mount]")
        mount.evaluate("(root) => root.diagramEngine.Select(['1'])")
        page.get_by_role("button", name="Edit motion", exact=True).click()
        editor = page.get_by_role("dialog", name="Edit motion")
        editor.get_by_label("Property").select_option("x")
        editor.get_by_role("button", name="Add track", exact=True).click()
        track = editor.locator(".de-motion-track").first
        assert track.locator("summary").evaluate("(element) => element === document.activeElement")
        assert editor.get_by_label("Target").locator("option:checked").inner_text().startswith("String identity")
        track.get_by_role("group", name="Keyframe 1").get_by_label("Value").fill("-0")
        track.get_by_role("group", name="Keyframe 2").get_by_label("Value").fill("280")
        track.get_by_role("button", name="Add keyframe").click()
        track.get_by_role("group", name="Keyframe 2").get_by_label("Value").fill("150")
        track.get_by_role("group", name="Keyframe 3").get_by_label("Time (s)").fill("1")
        editor.get_by_role("button", name="Save motion").click()
        assert "strictly increasing" in editor.get_by_role("alert").inner_text()
        assert not mount.evaluate("(root) => Boolean(root.diagramEngine.Save().metadata.diagramEngineMotion)")
        track.get_by_role("group", name="Keyframe 3").get_by_label("Time (s)").fill("2")
        page.screenshot(path=folder / "motion-keyframes.png")
        editor.get_by_role("button", name="Save motion").click()
        editor.wait_for(state="hidden")
        getter = "(root) => root.diagramEngine.Save().metadata.diagramEngineMotion"
        authored = mount.evaluate(getter)
        assert authored["tracks"][0]["target"] == "1"
        assert authored["tracks"][0]["keyframes"] == [
            {"time": 0, "value": 0}, {"time": 1, "value": 150}, {"time": 2, "value": 280},
        ]
        assert mount.evaluate(f"(root) => Object.is(({getter})(root).tracks[0].keyframes[0].value, -0)")
        mount.evaluate("(root) => root.diagramEngine.Undo()")
        assert mount.evaluate(getter) is None
        mount.evaluate("(root) => root.diagramEngine.Redo()")
        assert mount.evaluate(getter) == authored
        page.get_by_role("button", name="Edit motion", exact=True).click()
        editor.locator("summary", has_text="Parameters and external inputs").click()
        editor.get_by_role("button", name="Add parameter").click()
        parameter = editor.get_by_role("group", name="Parameter 1")
        parameter.get_by_label("Name").fill("reserve")
        parameter.get_by_label("Default").fill("0.6")
        editor.get_by_label("Property").select_option("value")
        editor.get_by_label("Source").select_option("expression")
        editor.get_by_role("button", name="Add track", exact=True).click()
        numeric = editor.locator(".de-motion-track").nth(1)
        numeric.get_by_label("Expression").fill('["parameter","reserve"]')
        numeric.get_by_label("Suffix").fill(" MW")
        numeric.get_by_label("Decimal places").fill("2")
        page.set_viewport_size({"width": 390, "height": 720})
        page.screenshot(path=folder / "motion-parameters-mobile.png")
        editor.get_by_role("button", name="Save motion").click()
        editor.wait_for(state="hidden")
        retained = mount.evaluate(getter)
        assert retained["parameters"][0]["value"] == 0.6
        assert retained["tracks"][1]["expression"] == ["parameter", "reserve"]
        page.get_by_role("button", name="Edit motion", exact=True).click()
        editor.locator("summary", has_text="Timeline cues").click()
        editor.get_by_role("button", name="Add cue", exact=True).click()
        editor.get_by_label("Cue label").fill("Reserve starts")
        editor.get_by_label("Cue time (s)").fill("0.75")
        editor.get_by_role("button", name="Save motion", exact=True).click()
        editor.wait_for(state="hidden")
        retained = mount.evaluate(getter)
        assert retained["events"] == [{"name": "cue1", "label": "Reserve starts", "time": .75}]
        page.get_by_role("button", name="Motion", exact=True).click()
        player = page.get_by_role("dialog", name="Motion preview")
        player.locator("summary", has_text="Timeline cues").click()
        player.get_by_role("button", name="Reserve starts · 0.75 s", exact=True).click()
        assert player.get_by_role("status").inner_text() == "Reserve starts"
        assert float(player.get_by_role("slider", name="Time").input_value()) == .75
        with page.expect_download() as transfer:
            player.get_by_role("button", name="Download SVG frame", exact=True).click()
        path = folder / "reviewed-frame.svg"
        transfer.value.save_as(path)
        content = path.read_text(encoding="utf-8")
        assert 'data-motion-time="0.75"' in content and "0.60 MW" in content
        player.locator("summary", has_text="Simulation parameters").click()
        mount.evaluate("(root) => root.diagramEngine.SeekMotion(1, {reserve: 0.8})")
        assert float(player.get_by_label("reserve").input_value()) == .8
        assert "0.80 MW" in player.locator("svg[data-motion-time]").text_content()
        assert mount.evaluate(getter)["parameters"][0]["value"] == .6
        player.get_by_role("button", name="Close motion", exact=True).click()
        player.wait_for(state="hidden")
        page.get_by_role("button", name="Edit motion", exact=True).click()
        editor.get_by_role("button", name="Remove motion", exact=True).click()
        editor.get_by_role("button", name="Cancel", exact=True).click()
        assert mount.evaluate(getter) == retained
        page.get_by_role("button", name="Edit motion", exact=True).click()
        editor.get_by_role("button", name="Remove motion", exact=True).click()
        editor.get_by_role("button", name="Save removal", exact=True).click()
        assert mount.evaluate(getter) is None
        mount.evaluate("(root) => root.diagramEngine.Undo()")
        assert mount.evaluate(getter) == retained
        assert not errors, errors
    print("Motion authoring checks passed in headless", channel)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("evidence", type=Path)
    parser.add_argument("--channel", default="chrome")
    args = parser.parse_args()
    check(args.evidence.resolve(), args.channel)
