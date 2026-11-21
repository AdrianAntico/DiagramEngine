"""Verify an editable four-bar mechanism against measured link lengths and a published pose."""

import argparse
import json
from math import atan2, cos, degrees, dist, pi, radians, sin
from pathlib import Path
import runpy
from struct import unpack
import subprocess

from diagramengine import Code, EvaluateMotion, Open, Save


def independent_pose(crank_degrees):
    # Solve for B in polar coordinates about O4. The joint is above the
    # ground line for this branch. Length AB brackets one root in [0, pi].
    a = (.2 * cos(radians(crank_degrees)), .2 * sin(radians(crank_degrees)))
    low, high = 0., pi
    for _ in range(58):
        rocker = (low + high) * .5
        b = (.5 + .5 * cos(rocker), .5 * sin(rocker))
        if dist(a, b) > .6:
            low = rocker
        else:
            high = rocker
    rocker = (low + high) * .5
    b = (.5 + .5 * cos(rocker), .5 * sin(rocker))
    coupler = atan2(b[1] - a[1], b[0] - a[0])
    c = (a[0] + .4 * cos(coupler + pi/6), a[1] + .4 * sin(coupler + pi/6))
    return {"A": a, "B": b, "C": c}, degrees(coupler), degrees(rocker)


def inspect_sample(diagram, time, correction=0., live=None):
    raw_encoder = 135. + 90.*time if live is None else live
    result = EvaluateMotion(
        diagram, time, parameters={"zero-offset": correction},
        signals=None if live is None else {"crank-encoder": live},
    )
    assert result["signals"]["crank-encoder"] == raw_encoder, result
    assert result["parameters"]["zero-offset"] == correction, result
    assert "published-pose" in [event["name"] for event in result["events"]], result
    changes = {(r["target"], r["property"]): r["value"] for r in result["changes"]}
    from_diagram = {
        identity: ((changes[identity, "x"] + 18 - 259) / 500,
                   (351 - 18 - changes[identity, "y"]) / 500)
        for identity in ("A", "B", "C")
    }
    expected, coupler, rocker = independent_pose(raw_encoder + correction)
    errors = {key: dist(from_diagram[key], expected[key]) for key in expected}
    assert max(errors.values()) < 2e-12, errors
    a, b, c = (from_diagram[k] for k in ("A", "B", "C"))
    lengths = {"crank": dist((0., 0.), a), "coupler": dist(a, b),
               "rocker": dist((.5, 0.), b), "probe": dist(a, c)}
    for actual, target in zip(lengths.values(), (.2, .6, .5, .4)):
        assert abs(actual - target) < 2e-12, lengths
    assert abs(changes["output-value", "value"] - rocker) < 2e-10
    assert abs(changes["probe-x-value", "value"] - c[0]) < 2e-12
    assert abs(changes["probe-y-value", "value"] - c[1]) < 2e-12
    return {"time": time, "encoder_degrees": raw_encoder, "host_signal": live is not None,
            "correction_degrees": correction, "coupler_degrees": coupler, "rocker_degrees": rocker,
            "coordinates_m": from_diagram, "lengths_m": lengths, "maximum_residual_m": max(errors.values())}


def verify_reader(output, diagram):
    from playwright.sync_api import sync_playwright

    html = (output / "four-bar-motion.html").resolve().as_uri()
    with sync_playwright() as playwright, playwright.chromium.launch(
            channel="chrome", headless=True, args=["--disable-gpu", "--renderer-process-limit=1"]) as browser:
        page = browser.new_page(viewport={"width": 1160, "height": 850})
        page.set_default_timeout(6000)
        page.goto(html)
        mount = "[data-de-mount]"
        saved = lambda: page.locator(mount).evaluate("element => element.diagramEngine.Save()")
        before = saved()
        page.get_by_role("button", name="Motion", exact=True).click()
        player = page.get_by_role("dialog", name="Motion preview")
        transport = player.get_by_role("region", name="Motion playback")
        picture = player.locator("svg[data-motion-time]")
        picture.wait_for()
        assert picture.bounding_box()["width"] > 300
        player.screenshot(path=output / "published-pose.chrome.png", animations="disabled")
        player.get_by_role("button", name="Next frame").click()
        assert abs(float(picture.get_attribute("data-motion-time")) - 1/60) < 1e-12
        player.get_by_role("button", name="Previous frame").click()
        assert float(picture.get_attribute("data-motion-time")) == 0.
        receipt = page.locator(mount).evaluate(
            "element => element.diagramEngine.SeekMotion(1.1, {'zero-offset':15}, {'crank-encoder':260})"
        )
        assert receipt == EvaluateMotion(diagram, 1.1, {"zero-offset": 15}, {"crank-encoder": 260})
        visible = picture.evaluate("""svg => {
          const shapes = Object.fromEntries([...svg.querySelectorAll('[data-node-id]')].map(node => [
            JSON.parse(node.getAttribute('data-node-id')), node]));
          const joint = id => {
            const matrix = shapes[id].transform.baseVal.consolidate().matrix;
            return [matrix.e, matrix.f];
          };
          const getEnds = id => {
            const path = [...svg.querySelectorAll('[data-edge-id]')].find(
              el => JSON.parse(el.getAttribute('data-edge-id')) === id);
            return [path.getPointAtLength(0), path.getPointAtLength(path.getTotalLength())].map(p => [p.x, p.y]);
          };
          return {x:shapes['probe-x-value'].querySelector('text').textContent,
            y:shapes['probe-y-value'].querySelector('text').textContent,
            A:joint('A'), B:joint('B'), C:joint('C'),
            O2:joint('O2'), O4:joint('O4'),
            links:Object.fromEntries(['frame','crank','coupler','rocker','probe'].map(id => [id,getEnds(id)]))};
        }""")
        values = {(item["target"], item["property"]): item for item in receipt["changes"]}
        for identity in ("A", "B", "C"):
            expected = [values[identity, "x"]["value"], values[identity, "y"]["value"]]
            assert dist(visible[identity], expected) < .001, (identity, visible[identity], expected)
        assert visible["x"] == values["probe-x-value", "value"]["label"]
        assert visible["y"] == values["probe-y-value", "value"]["label"]
        for label, source, target in (("frame", "O2", "O4"), ("crank", "O2", "A"),
                                      ("coupler", "A", "B"), ("rocker", "O4", "B"),
                                      ("probe", "A", "C")):
            u, v = ([coordinate + 18 for coordinate in visible[end]] for end in (source, target))
            start, end = visible["links"][label]
            length = dist(u, v)
            direction = [(b - a) / length for a, b in zip(u, v)]
            assert dist(start, [a + 18*d for a, d in zip(u, direction)]) < .001, (label, start, u, v)
            assert dist(end, [b - 18*d for b, d in zip(v, direction)]) < .001, (label, end, u, v)
        player.screenshot(path=output / "live-encoder.chrome.png", animations="disabled")
        transport.get_by_role("button", name="Play", exact=True).click()
        page.wait_for_function("Number(document.querySelector('svg[data-motion-time]').dataset.motionTime) > 1.15")
        transport.get_by_role("button", name="Pause", exact=True).click()
        transport.get_by_role("button", name="Play", exact=True).wait_for()
        player.get_by_role("button", name="Close motion").click()
        assert saved() == before
    return {"visible_live_values": visible, "step_and_pause": True, "playback_preserved_document": True}


def verify(output, rscript=None, chrome=False):
    src = Path(__file__).resolve().parents[1] / "examples" / "four-bar-motion.py"
    export = runpy.run_path(str(src))["export_example"]
    diagram = export(output)
    cases = [inspect_sample(diagram, t) for t in (0., .375, 1., 2., 3., 4.)]
    cases.extend((inspect_sample(diagram, 1.1, correction=-12.),
                  inspect_sample(diagram, 1.1, correction=15., live=260.)))
    published = cases[0]
    assert round(published["coupler_degrees"], 2) == 34.18, published
    assert round(published["rocker_degrees"], 2) == 106.86, published
    assert tuple(round(coordinate, 4) for coordinate in published["coordinates_m"]["C"]) == (.0328, .5015)
    native = output / "four-bar-motion.diagram.json"
    assert Open(native) == diagram
    generated = {}
    python_code = Code(diagram)
    (output / "four-bar-motion.py").write_text(python_code, encoding="utf-8")
    exec(compile(python_code, str(output / "four-bar-motion.py"), "exec"), generated)
    assert generated["diagram"] == diagram
    verification = {"native_save_reopen": True, "generated_python_replays": True, "cases": cases,
                    "generated_r_replays": None, "rnative_sample": None}
    if rscript:
        r_code = output / "four-bar-motion.R"
        saved_from_r = output / "four-bar-motion.from-r.diagram.json"
        motion_from_r = output / "four-bar-motion.sample-r.json"
        binary_from_r = output / "four-bar-motion.values-r.f64"
        r_code.write_text(r_code.read_text(encoding="utf-8") +
                          f'\nSave(diagram, "{saved_from_r.as_posix()}")\n' +
                          'sample <- EvaluateMotion(diagram, time = 0)\n' +
                          'writeBin(vapply(sample$changes, function(change) change$value, 0.0), ' +
                          f'"{binary_from_r.as_posix()}", size = 8L, endian = "little")\n' +
                          'writeLines(enc2utf8(jsonlite::toJSON(sample, auto_unbox = TRUE)), ' +
                          f'"{motion_from_r.as_posix()}", useBytes = TRUE)\n', encoding="utf-8")
        subprocess.run([rscript, "--vanilla", str(r_code)], check=True, timeout=35)
        assert Open(saved_from_r) == diagram
        r_sample = json.loads(motion_from_r.read_text(encoding="utf-8"))
        reported_values = unpack("<" + "d"*len(r_sample["changes"]), binary_from_r.read_bytes())
        for change, value in zip(r_sample["changes"], reported_values):
            change["value"] = value
        assert r_sample == EvaluateMotion(diagram, 0.), r_sample
        verification.update(generated_r_replays=True, rnative_sample=True)
    saved_again = output / "four-bar-motion.reopened.json"
    Save(Open(native), saved_again)
    assert native.read_bytes() == saved_again.read_bytes()
    verification["native_bytes_replay"] = True
    if chrome:
        verification["headless_chrome"] = verify_reader(output, diagram)
    (output / "verification.json").write_text(json.dumps(verification, indent=2), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--rscript")
    parser.add_argument("--chrome", action="store_true")
    opts = parser.parse_args()
    verify(opts.output, opts.rscript, opts.chrome)
