"""Verify retained, atomic host updates on the actual standalone motion player."""
import math
import os
from pathlib import Path
import runpy

import pytest

import diagramengine as de


@pytest.fixture(scope="module")
def rack():
    example = Path(__file__).parents[1] / "examples" / "rack-drive-motion.py"
    return runpy.run_path(str(example))["rack_drive"]()


def test_native_rack_geometry_uses_prepared_or_exact_live_inputs(rack, tmp_path):
    source = tmp_path / "rack.json"
    de.Save(rack, source)
    reopened = de.Open(source)
    assert reopened == rack
    origin = 500-12*math.tau*72/20
    for angle in (0, .375, -.65):
        frame = de.EvaluateMotion(reopened, .623, signals={"encoder": angle, "torque": 2.75})
        moves = {(r["target"], r["property"]): r["value"] for r in frame["changes"]}
        assert moves["drive.rotor", "rotation"] == pytest.approx(math.degrees(angle))
        assert moves["rack", "x"] == pytest.approx(origin-72*angle)
        assert moves["readout.torque", "value"] == 2.75
    namespace = {}
    exec(compile(de.Code(rack, language="python"), "<generated rack>", "exec"), namespace)
    assert namespace["diagram"] == rack


def test_host_updates_continue_playback_and_retain_partial_overrides(rack, tmp_path):
    playwright = pytest.importorskip("playwright.sync_api")
    html = tmp_path / "rack.html"
    de.Export(rack, html, mode="reader")
    channel = os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL", "chrome")
    with playwright.sync_playwright() as pw:
        try:
            browser = pw.chromium.launch(channel=channel, headless=True)
        except playwright.Error as error:
            pytest.skip(f"headless browser unavailable: {error}")
        with browser:
            page = browser.new_page(viewport={"width": 1200, "height": 840})
            page.goto(html.as_uri())
            root = page.locator("[data-de-mount]")
            before = root.evaluate("el => JSON.stringify(el.diagramEngine.Save())")
            page.get_by_role("button", name="Motion", exact=True).click()
            page.get_by_role("button", name="Play", exact=True).click()
            page.wait_for_function("Number(document.querySelector('.de-motion-picture svg').dataset.motionTime) > .1")
            receipt = root.evaluate("""el => {
              const a=el.diagramEngine;
              const first=a.UpdateMotionInputs({signals:{encoder:.45,torque:-0}});
              let message;
              try {a.UpdateMotionInputs({signals:{encoder:.8,typo:1}});}
              catch(error){message=error.message;}
              const second=a.UpdateMotionInputs({signals:{torque:2.75}});
              return {message,fresh:first.time>0,preservedZero:Object.is(first.signals.torque,-0),
                first:first.signals.encoder,second,}
            }""")
            assert "Unknown motion signal" in receipt["message"]
            assert receipt["fresh"] and receipt["preservedZero"]
            assert receipt["first"] == .45
            assert receipt["second"]["signals"] == {"encoder": .45, "torque": 2.75}
            page.get_by_role("button", name="Pause", exact=True).wait_for()
            page.wait_for_function("""time =>
              Number(document.querySelector('.de-motion-picture svg').dataset.motionTime) > time+.06""",
                arg=receipt["second"]["time"])
            actual = page.locator(".de-motion-picture svg").get_by_text("2.8 N·m", exact=True)
            actual.wait_for()
            rendered_x = page.locator(".de-motion-picture svg").evaluate("""svg =>
              [...svg.querySelectorAll('[data-node-id]')]
                .find(part=>JSON.parse(part.dataset.nodeId)==='rack').transform.baseVal.consolidate().matrix.e""")
            assert rendered_x == pytest.approx(500-12*math.tau*72/20-72*.45, abs=2e-5)
            reset = root.evaluate("el=>el.diagramEngine.UpdateMotionInputs({signals:{encoder:null}})")
            expected = de.EvaluateMotion(rack, reset["time"])["signals"]["encoder"]
            assert reset["signals"]["encoder"] == pytest.approx(expected)
            assert reset["signals"]["torque"] == 2.75
            cleared = root.evaluate("el=>el.diagramEngine.UpdateMotionInputs({signals:null})")
            assert cleared["signals"] == pytest.approx(de.EvaluateMotion(rack, cleared["time"])["signals"])
            assert root.evaluate("el=>JSON.stringify(el.diagramEngine.Save())") == before
            page.get_by_role("button", name="Pause", exact=True).click()
            page.get_by_role("button", name="Close motion", exact=True).click()
            assert root.evaluate("el=>typeof el.diagramEngine.UpdateMotionInputs") == "undefined"


def test_static_reader_can_open_motion_without_starting_its_player(rack, tmp_path):
    playwright = pytest.importorskip("playwright.sync_api")
    plain = de.Diagram([de.Node("static", "Static")], id="ordinary-reader")
    html = tmp_path / "ordinary.html"
    de.Export(plain, html, mode="reader")
    with playwright.sync_playwright() as pw:
        try:
            browser = pw.chromium.launch(channel=os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL", "chrome"), headless=True)
        except playwright.Error as error:
            pytest.skip(f"headless browser unavailable: {error}")
        with browser:
            page = browser.new_page()
            page.goto(html.as_uri())
            root = page.locator("[data-de-mount]")
            motion = page.get_by_role("button", name="Motion", exact=True)
            assert motion.count() == 0
            assert page.get_by_role("button", name="Edit motion", exact=True).count() == 0
            assert root.evaluate("el=>typeof el.diagramEngine.MotionFrameSVG") == "undefined"
            root.evaluate("""(el,doc)=>{el.hostWitness=el.diagramEngine;el.diagramEngine.Open(doc);}""", rack)
            motion.wait_for()
            assert root.evaluate("el=>el.hostWitness===el.diagramEngine")
            assert root.evaluate("el=>typeof el.diagramEngine.SeekMotion") == "undefined"
            motion.click()
            page.get_by_role("dialog", name="Motion preview").wait_for()
            assert root.evaluate("el=>typeof el.diagramEngine.SeekMotion") == "function"
            page.get_by_role("button", name="Close motion", exact=True).click()
            page.wait_for_function("document.activeElement?.textContent==='Motion'")
            assert root.evaluate("el=>typeof el.diagramEngine.SeekMotion") == "undefined"
            motion.click()
            page.get_by_role("dialog", name="Motion preview").wait_for()
            root.evaluate("(el,doc)=>el.diagramEngine.Open(doc)", plain)
            motion.wait_for(state="detached")
            page.get_by_role("dialog", name="Motion preview").wait_for(state="detached")
            assert root.evaluate("el=>typeof el.diagramEngine.SeekMotion") == "undefined"
            assert root.evaluate("el=>el.hostWitness===el.diagramEngine")
