import os
from pathlib import Path
import runpy

import pytest

from diagramengine import Export


def test_camera_keeps_pointer_anchor_and_uses_real_touch_pinch(tmp_path):
    playwright = pytest.importorskip("playwright.sync_api")
    example = Path(__file__).parents[1] / "examples" / "rack-drive-motion.py"
    study = runpy.run_path(str(example))["rack_drive"]()
    html = tmp_path / "study.html"
    Export(study, html, mode="reader")
    channel = os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL", "chrome")
    with playwright.sync_playwright() as pw:
        try:
            browser = pw.chromium.launch(channel=channel, headless=True)
        except playwright.Error as error:
            pytest.skip(f"headless browser unavailable: {error}")
        with browser:
            desktop = browser.new_page(viewport={"width": 1280, "height": 850})
            desktop.goto(html.as_uri())
            desktop.get_by_role("button", name="Motion", exact=True).click()
            stage = desktop.get_by_role("region", name="Animated diagram")
            svg = stage.locator("svg")
            fit = svg.get_attribute("viewBox")
            box = svg.bounding_box()
            point = [round(box["x"] + .63*box["width"]), round(box["y"] + .44*box["height"])]

            def mapped():
                return svg.evaluate("""(svg,[x,y])=>{
                  const p=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM().inverse());
                  return [p.x,p.y];
                }""", point)

            before = mapped()
            desktop.mouse.move(*point)
            desktop.keyboard.down("Control")
            desktop.mouse.wheel(0, -150)
            desktop.keyboard.up("Control")
            desktop.wait_for_function("""fit =>
                document.querySelector('.de-motion-picture svg').getAttribute('viewBox')!==fit""", arg=fit)
            assert mapped() == pytest.approx(before, abs=.015)
            stage.focus()
            desktop.keyboard.press("Home")
            assert svg.get_attribute("viewBox") == fit
            desktop.keyboard.press("Space")
            desktop.get_by_role("button", name="Pause", exact=True).wait_for()
            desktop.keyboard.press("Space")
            desktop.get_by_role("button", name="Play", exact=True).wait_for()
            desktop.close()

            context = browser.new_context(viewport={"width": 390, "height": 844},
                                          is_mobile=True, has_touch=True, device_scale_factor=1)
            page = context.new_page()
            page.goto(html.as_uri())
            page.get_by_role("button", name="Motion", exact=True).click()
            canvas = page.locator(".de-motion-picture svg")
            original = canvas.get_attribute("viewBox")
            width = float(original.split()[2])
            bounds = canvas.bounding_box()
            x = round(bounds["x"] + .5*bounds["width"])
            y = round(bounds["y"] + .5*bounds["height"])
            touch = context.new_cdp_session(page)
            touch.send("Input.dispatchTouchEvent", {"type": "touchStart",
                "touchPoints": [{"x": x-28, "y": y, "id": 1}, {"x": x+28, "y": y, "id": 2}]})
            touch.send("Input.dispatchTouchEvent", {"type": "touchMove",
                "touchPoints": [{"x": x-56, "y": y, "id": 1}, {"x": x+56, "y": y, "id": 2}]})
            touch.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
            changed = canvas.get_attribute("viewBox")
            assert float(changed.split()[2]) == pytest.approx(width/2, rel=.035)
            page.get_by_role("slider", name="Time").fill("1.417")
            assert canvas.get_attribute("viewBox") == changed
            context.close()
