"""Verify the public damped oscillator with an independent numerical integrator."""

import argparse
import json
from pathlib import Path
import runpy
import subprocess

from diagramengine import Code, EvaluateMotion, Export, ExportMotion, Open, Save


def integrate(mass, stiffness, damping, initial, targets):
    step = 1 / 480

    def derivative(state):
        x, v = state
        return v, (-damping*v - stiffness*x) / mass

    def offset(state, tangent, interval):
        return tuple(value+slope*interval for value, slope in zip(state, tangent))

    state = (initial, 0.)
    samples = {0: state}
    wanted = {round(time/step): time for time in targets}
    for tick in range(1, max(wanted)+1):
        k1 = derivative(state)
        k2 = derivative(offset(state, k1, step/2))
        k3 = derivative(offset(state, k2, step/2))
        k4 = derivative(offset(state, k3, step))
        tangent = ((a+2*b+2*c+d)/6 for a, b, c, d in zip(k1, k2, k3, k4))
        state = offset(state, tangent, step)
        if tick in wanted:
            samples[wanted[tick]] = state
    return samples


def verify(output, rscript, channel):
    from playwright.sync_api import sync_playwright

    output.mkdir()
    source = Path(__file__).parents[1] / "examples" / "damped-oscillator-motion.py"
    diagram = runpy.run_path(str(source))["build"]()
    reference = integrate(1, 16, 1.5, .12, (0, .5, 1, 2.5, 4, 8))
    residuals = []
    for time, (x, v) in reference.items():
        signals = EvaluateMotion(diagram, time)["signals"]
        residuals.append({"time": time, "x_m": abs(signals["displacement"]-x),
                          "v_m_s": abs(signals["velocity"]-v)})
    maximum = max(max(row["x_m"], row["v_m_s"]) for row in residuals)
    assert maximum < 5e-10
    native = output / "damped-oscillator.diagram.json"
    Save(diagram, native)
    assert Open(native) == diagram
    source_py = output / "damped-oscillator.py"
    source_py.write_text(Code(diagram), encoding="utf-8")
    assert runpy.run_path(str(source_py))["diagram"] == diagram
    if rscript:
        source_r = output / "damped-oscillator.R"
        source_r.write_text(Code(diagram, language="r")
                            + '\nSave(diagram, commandArgs(trailingOnly=TRUE)[[1]])\n', encoding="utf-8")
        r_native = output / "damped-oscillator-r.diagram.json"
        subprocess.run([rscript, str(source_r), str(r_native)], check=True, timeout=35)
        assert Open(r_native) == diagram
    html = output / "damped-oscillator.html"
    Export(diagram, html, mode="reader")
    with sync_playwright() as playwright, playwright.chromium.launch(headless=True, channel=channel) as browser:
        page = browser.new_page(viewport={"width": 1280, "height": 870})
        page.set_default_timeout(8000)
        page.goto(html.as_uri())
        page.get_by_role("button", name="Motion", exact=True).click()
        page.wait_for_function("Boolean(document.querySelector('[data-de-mount]').diagramEngine.SeekMotion)")
        seek = "document.querySelector('[data-de-mount]').diagramEngine.SeekMotion(2.5)"
        receipt = EvaluateMotion(diagram, 2.5)
        assert page.evaluate(seek) == receipt
        edits = {(change["target"], change["property"]): change["value"] for change in receipt["changes"]}
        assert abs(175 + edits["spring-coils", "width"] - edits["release-mass", "x"]) < 1e-12
        canvas = page.get_by_role("region", name="Animated diagram", exact=True)
        assert canvas.locator("svg[data-motion-time='2.5']").count() == 1
        pixels = canvas.evaluate("""canvas => {
          const node = id => [...canvas.querySelectorAll('[data-node-id]')].find(
            item => JSON.parse(item.getAttribute('data-node-id')) === id);
          const spring = node('spring-coils').transform.baseVal.consolidate().matrix;
          const mass = node('release-mass').transform.baseVal.consolidate().matrix;
          return {springAt:spring.e+351*spring.a, massAt:mass.e,
                  reading:node('x-value').querySelector('text').textContent};
        }""")
        assert abs(pixels["springAt"]-pixels["massAt"]) < 1e-3, pixels
        assert pixels["reading"] == "-18.33 mm"
    ExportMotion(diagram, output / "damped-oscillator-2.5.png", start=2.5, width=1100, height=630, channel=channel)
    (output / "verification.json").write_text(json.dumps({"residuals": residuals, "maximum": maximum,
        "visible_pose": pixels, "r_replay": bool(rscript), "note": "R and Python preserve the prepared trace."},
        indent=2)+"\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--rscript")
    parser.add_argument("--channel", default="chrome")
    args = parser.parse_args()
    verify(args.output.resolve(), args.rscript, args.channel)
