"""Exercise live cues and retained readout geometry in a standalone reader."""
from dataclasses import asdict
import os
from pathlib import Path
import runpy

import pytest

import diagramengine as de


def test_pump_playback_announces_cue_and_wraps_readouts_without_mutation(tmp_path):
    playwright = pytest.importorskip("playwright.sync_api")
    example = Path(__file__).parents[1] / "examples" / "pump-transfer-motion.py"
    study = runpy.run_path(str(example))["pump_transfer"]()
    phase = next(node for node in study["nodes"] if node["id"] == "phase")
    phase["NodeParams"].update(width=170, height=71)
    timeline = study["metadata"]["diagramEngineMotion"]
    caption = "Reserve path takes the current discharge load"
    timeline["tracks"].append(asdict(de.MotionTrack(
        "edge", "reserve.delivery", "label",
        [de.MotionKeyframe(0, ""), de.MotionKeyframe(4, caption)], interpolation="step",
    )))
    timeline["loop"] = True
    html = tmp_path / "pump.html"
    de.Export(de.Open(study), html, mode="reader")
    with playwright.sync_playwright() as pw:
        try:
            browser = pw.chromium.launch(channel=os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL", "chrome"), headless=True)
        except playwright.Error as error:
            pytest.skip(f"headless Chrome unavailable: {error}")
        with browser:
            page = browser.new_page(viewport={"width": 1320, "height": 975})
            page.goto(html.as_uri())
            mount = page.locator("[data-de-mount]")
            before = mount.evaluate("el => JSON.stringify(el.diagramEngine.Save())")
            page.get_by_role("button", name="Motion", exact=True).click()
            player = page.get_by_role("region", name="Motion playback")
            slider = player.get_by_role("slider", name="Time")
            status = player.get_by_role("status")
            clock = "Number(document.querySelector('.de-motion-picture svg').dataset.motionTime)"
            slider.fill("3.84")
            assert status.text_content() == ""
            player.get_by_role("button", name="Play", exact=True).click()
            page.wait_for_function(f"{clock} >= 4.12", timeout=3000)
            assert player.get_by_role("button", name="Pause", exact=True).is_enabled()
            assert status.text_content() == "Open reserve pump path"
            player.get_by_role("button", name="Pause", exact=True).click()
            geometry = player.evaluate("""player => {
              const svg=player.querySelector('svg');
              const label=[...svg.querySelectorAll('[data-node-id]')]
                .find(part=>JSON.parse(part.dataset.nodeId)==='phase').querySelector(':scope > text');
              const caption=[...svg.querySelectorAll('[data-edge-label-id]')]
                .find(part=>JSON.parse(part.dataset.edgeLabelId)==='reserve.delivery');
              const box=label.getBBox();
              const clip=svg.querySelector(label.getAttribute('clip-path').slice(4,-1)+' rect');
              const plate=caption.querySelector('rect'),ink=caption.querySelector('text').getBBox();
              const lines=text=>[...text.querySelectorAll('tspan')].map(span=>span.textContent);
              return {label:lines(label),caption:lines(caption),
                labelFits:box.width<=clip.width.baseVal.value&&box.height<=clip.height.baseVal.value,
                captionFits:ink.width<plate.width.baseVal.value&&ink.height<plate.height.baseVal.value};
            }""")
            assert geometry["label"] == ["Handover in", "progress"]
            assert " ".join(geometry["caption"]) == caption
            assert len(geometry["caption"]) >= 2
            assert geometry["labelFits"] and geometry["captionFits"]
            assert mount.evaluate("""el => {
              const image=new DOMParser().parseFromString(el.diagramEngine.MotionFrameSVG(),'image/svg+xml');
              const phase=[...image.querySelectorAll('[data-node-id]')]
                .find(part=>JSON.parse(part.getAttribute('data-node-id'))==='phase');
              return phase.querySelectorAll(':scope > text > tspan').length;
            }""") == 2
            slider.fill("11.84")
            assert status.text_content() == "Release lead pump"
            player.get_by_role("button", name="Play", exact=True).click()
            page.wait_for_function(f"{clock} < 1 && {clock} > .05", timeout=3000)
            assert status.text_content() == ""
            assert mount.evaluate("el => JSON.stringify(el.diagramEngine.Save())") == before
