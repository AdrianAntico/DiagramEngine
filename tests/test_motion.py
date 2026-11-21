"""Native motion preserves the authored model and evaluates data at explicit times."""
from dataclasses import replace
from importlib.util import find_spec
import json
import math
import os
from pathlib import Path
import shutil
import subprocess

import pytest

import diagramengine as de


def expression(operation, *arguments):
    return de.MotionExpression(operation, *arguments)


def native_motion():
    source = de.Diagram(
        [de.Node(1, "Numeric", metadata={"zero": -0.0}), de.Node("1", "String")],
        [de.Edge(1, 1, "1")], id="motion-check")
    signal = de.SampleMotionSignal("position", [0, 2], lambda time: 60 + time * 10)
    parameters = [de.MotionVariable("offset", 5, 0, 20, "Sensor offset", "mm")]
    tracks = [
        de.MotionTrack("node", 1, "x", [de.MotionKeyframe(0, -0.0), de.MotionKeyframe(2, 100)]),
        de.MotionTrack("node", "1", "value", expression=expression("add",
                       expression("signal", "position"), expression("parameter", "offset")),
                       suffix=" mm", decimals=2),
        de.MotionTrack("edge", 1, "visible", [de.MotionKeyframe(0, True), de.MotionKeyframe(1, False)],
                       interpolation="step"),
    ]
    timeline = de.MotionTimeline(2, tracks, parameters, [signal], [de.MotionEvent("at-half", 1, "Halfway")], fps=20)
    return source, timeline


def test_motion_clocks_editing_and_native_reconstruction(tmp_path):
    source, definition = native_motion()
    marked = de.WithMotion(source, definition)
    assert "diagramEngineMotion" not in source["metadata"]
    start = de.EvaluateMotion(marked, 0)
    assert math.copysign(1, start["changes"][0]["value"]) == -1
    result = de.EvaluateMotion(marked, 1, {"offset": 4}, {"position": 96.25})
    assert result["parameters"] == {"offset": 4} and result["signals"] == {"position": 96.25}
    assert result["changes"] == [
        {"kind": "node", "target": 1, "property": "x", "value": 50},
        {"kind": "node", "target": "1", "property": "value", "value": 100.25, "label": "100.25 mm"},
        {"kind": "edge", "target": 1, "property": "visible", "value": False},
    ]
    assert result["events"] == [{"name": "at-half", "time": 1, "label": "Halfway"}]
    offline = de.EvaluateMotion(marked, 1)
    assert offline["signals"] == {"position": 70}
    assert offline["changes"][1]["label"] == "75.00 mm"
    assert de.EvaluateMotion(marked, 1, {"offset": 4}, {"position": 96.25}) == result
    assert de.WithMotion(marked, None) == source
    assert de.EvaluateMotion(de.Rename(marked, "1", "renamed"), 1)["changes"][1]["target"] == "renamed"
    assert de.EvaluateMotion(de.Rename(marked, 1, "edge", kind="edge"), 1)["changes"][2]["target"] == "edge"
    reloaded = de.Open(de.Save(marked, tmp_path / "carrier.diagram.json"))
    assert de._native_json(reloaded) == de._native_json(marked)
    assert "MotionTimeline" in de.Discover() and "ExportMotion" in de.Discover()


def test_motion_refuses_invalid_ranges_tracks_and_expressions():
    source, definition = native_motion()
    marked = de.WithMotion(source, definition)
    for overrides, signals, message in (({"offset": 21}, None, "override is outside"),
                                         ({}, {"unknown": 5}, "unknown signal")):
        with pytest.raises(ValueError, match=message):
            de.EvaluateMotion(marked, 1, overrides, signals)
    with pytest.raises(ValueError, match="outside the timeline"):
        de.EvaluateMotion(marked, 2.01)
    for track, message in (
        (replace(definition.tracks[0], target="unseen"), "target is absent"),
        (replace(definition.tracks[0], keyframes=[de.MotionKeyframe(0, 1), de.MotionKeyframe(0, 2)]),
         "strictly increasing"),
        (replace(definition.tracks[0], keyframes=(), expression=expression("exec", "command")),
         "unknown operation"),
        (replace(definition.tracks[0], keyframes=(), expression=expression("parameter", "unknown")),
         "undeclared parameter"),
        (replace(definition.tracks[0], keyframes=(), expression=expression("sqrt", -1)), "finite number"),
    ):
        with pytest.raises(ValueError, match=message):
            de.WithMotion(source, replace(definition, tracks=[track]))
    with pytest.raises(ValueError, match="duplicate track"):
        de.WithMotion(source, replace(definition, tracks=[definition.tracks[0], definition.tracks[0]]))


def test_motion_refuses_invalid_exports_before_opening_a_browser(tmp_path):
    source, definition = native_motion()
    with pytest.raises(ValueError, match="requires a native timeline"):
        de.ExportMotion(source, tmp_path / "pose.svg")
    marked = de.WithMotion(source, definition)
    with pytest.raises(ValueError, match="outside the timeline"):
        de.ExportMotion(marked, tmp_path / "pose.svg", start=-.01)
    with pytest.raises(ValueError, match="only to MP4"):
        de.ExportMotion(marked, tmp_path / "pose.svg", fps=16)
    with pytest.raises(ValueError, match="requires an increasing time range"):
        de.ExportMotion(marked, tmp_path / "clip.mp4", stop=0, fps=16)
    assert not list(Path(tmp_path).iterdir())


def test_host_removals_retire_only_the_matching_typed_tracks(tmp_path):
    source, definition = native_motion()
    diagram = de.WithMotion(source, definition)
    edge_removed = de.Update(diagram, remove_edges=[1])
    assert len(de.EvaluateMotion(edge_removed, 1)["changes"]) == 2
    cut = de.Update(diagram, remove_nodes=[1], cascade=True)
    reopened = de.Open(de.Save(cut, tmp_path / "remaining.diagram.json"))
    remaining = de.EvaluateMotion(reopened, 1)
    assert [change["target"] for change in remaining["changes"]] == ["1"]
    assert remaining["events"] == [{"name": "at-half", "time": 1, "label": "Halfway"}]
    clean = de.WithMotion(source, replace(definition, tracks=[definition.tracks[2]], events=[]))
    assert "diagramEngineMotion" not in de.Update(clean, remove_edges=[1])["metadata"]


@pytest.mark.skipif(not os.getenv("DIAGRAMENGINE_R_LIBRARY") or not shutil.which("Rscript"),
                    reason="requires an installed R DiagramEngine library")
def test_installed_r_mechanism_and_motion_removal_parity(tmp_path):
    source, definition = native_motion()
    initial = tmp_path / "initial.diagram.json"
    de.Save(de.WithMotion(source, definition), initial)
    script = tmp_path / "native.R"
    script.write_text("""
library(DiagramEngine, lib.loc = Sys.getenv("DIAGRAMENGINE_R_LIBRARY"))
args <- commandArgs(TRUE)
active <- Open(args[[1]])
active <- Update(active, remove_nodes = list(1), cascade = TRUE)
sample <- EvaluateMotion(active, 1)
stopifnot(identical(sample$changes[[1]]$target, "1"))
stopifnot(length(sample$changes) == 1L, sample$events[[1]]$name == "at-half")
clock <- MotionExpression("time")
records <- list(MotionTrack("node", "test", "x", expression = SliderCrank(clock, 44, 146)),
                MotionTrack("node", "test", "y", expression = CamLift(clock, 1, 2, 8, 5)))
model <- WithMotion(Diagram(list(Node("test", "Mechanism"))), MotionTimeline(4, records))
stopifnot("SliderCrank" %in% names(Discover()), EvaluateMotion(model, 2)$changes[[2]]$value == 8)
cat(jsonlite::toJSON(sample, auto_unbox = TRUE))
""", encoding="utf-8")
    result = subprocess.run(["Rscript", str(script), str(initial)], capture_output=True,
                            text=True, encoding="utf-8", timeout=25, check=True)
    assert json.loads(result.stdout) == de.EvaluateMotion(de.Update(de.Open(initial), remove_nodes=[1], cascade=True), 1)


def test_mechanical_drivers_and_timeline_cues_are_deterministic():
    clock = expression("time")
    tracks = [
        de.MotionTrack("node", 1, "x", expression=de.SliderCrank(clock, 44, 146)),
        de.MotionTrack("node", 1, "y", expression=de.CamLift(clock, 1, 2, 8, 5)),
        de.MotionTrack("node", 1, "visible", expression=expression("event", "ready")),
    ]
    source = de.Diagram([de.Node(1, "Mechanism")])
    doc = de.WithMotion(source, de.MotionTimeline(8, tracks, events=[de.MotionEvent("ready", 2)]))
    for seconds, lift, visible in [(0, 0, False), (1, 0, False), (2, 8, True), (3, 0, True), (7, 8, True)]:
        sample = de.EvaluateMotion(doc, seconds)
        x, y, shown = [change["value"] for change in sample["changes"]]
        lateral = 44*math.sin(seconds)
        top = 44+146
        distance = 44*math.cos(seconds)+math.sqrt(146**2-lateral**2)
        assert x == pytest.approx(top-distance, abs=5e-14)
        assert y == pytest.approx(lift)
        assert shown is visible
    invalid = replace(tracks[0], expression=de.SliderCrank(clock, 44, 35))
    with pytest.raises(ValueError, match="longer connecting rod"):
        de.WithMotion(source, de.MotionTimeline(2, [invalid]))


@pytest.mark.skipif(find_spec("playwright") is None or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="requires opted-in installed headless browser")
def test_browser_keeps_morphing_ports_and_new_edge_readouts_on_their_geometry(tmp_path):
    from playwright.sync_api import sync_playwright

    square = [(0, 0), (1, 0), (1, 1), (0, 1)]
    narrower = [(0, 0), (.55, 0), (.55, 1), (0, 1)]
    nodes = [
        de.Node(1, "Polygon", de.NodeParams(x=160, y=180, width=180, height=90, shape="polygon", vertices=square),
                ports=[de.Port("out", side="right", label="Output")]),
        de.Node("1", "Target", de.NodeParams(x=560, y=180, width=180, height=90)),
        de.Node("far", "Monitor", de.NodeParams(x=160, y=380, width=180, height=90)),
        de.Node("end", "Endpoint", de.NodeParams(x=560, y=380, width=180, height=90)),
    ]
    edges = [
        de.Edge("morph", 1, "1", EdgeParams=de.EdgeParams(source_port="out", routing="straight")),
        de.Edge("readout", "far", "end", EdgeParams=de.EdgeParams(routing="straight")),
    ]
    tracks = [
        de.MotionTrack("node", 1, "vertices", [de.MotionKeyframe(0, square), de.MotionKeyframe(1, narrower)]),
        de.MotionTrack("edge", "readout", "value", expression=42, suffix=" kPa"),
    ]
    diagram = de.WithMotion(de.Diagram(nodes, edges), de.MotionTimeline(1, tracks))
    output = Path(de.Export(diagram, tmp_path / "motion.html", mode="reader"))
    with sync_playwright() as playwright, playwright.chromium.launch(
            headless=True, channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"]) as browser:
        page = browser.new_page(viewport={"width": 1000, "height": 820})
        page.goto(output.as_uri(), timeout=10_000)
        page.get_by_role("button", name="Motion", exact=True).click()
        player = page.get_by_role("dialog", name="Motion preview")
        page.wait_for_function("Boolean(document.querySelector('[data-de-mount]').diagramEngine.SeekMotion)")
        delivered = page.evaluate("document.querySelector('[data-de-mount]').diagramEngine.SeekMotion(1)")
        assert delivered == de.EvaluateMotion(diagram, 1)
        picture = player.locator("svg[data-motion-time]")
        before = picture.get_attribute("viewBox")
        player.get_by_role("button", name="Zoom in", exact=True).click()
        assert picture.get_attribute("viewBox") != before
        player.get_by_role("button", name="Reset view", exact=True).click()
        assert picture.get_attribute("viewBox") == before
        values = picture.evaluate("""svg => {
          const row = (attribute, id) => [...svg.querySelectorAll('['+attribute+']')].find(
              element => JSON.parse(element.getAttribute(attribute)) === id);
          const group = row('data-node-id', 1), marker = group.querySelector('circle');
          const port = new DOMPoint(marker.cx.baseVal.value, marker.cy.baseVal.value)
              .matrixTransform(group.transform.baseVal.consolidate().matrix);
          const edge = row('data-edge-id', 'morph').getPointAtLength(0);
          const path = row('data-edge-id', 'readout'), midpoint = path.getPointAtLength(path.getTotalLength()/2);
          const caption = row('data-edge-label-id','readout').querySelector('text');
          return {port:port.x, attached:edge.x, readout:caption.textContent,
                  center:+caption.getAttribute('x'), midpoint:midpoint.x};
        }""")
        assert values["port"] == values["attached"] == 259
        assert values["readout"] == "42 kPa"
        assert values["center"] == values["midpoint"] == 450


@pytest.mark.skipif(find_spec("playwright") is None or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="requires opted-in installed headless browser")
def test_nested_motion_rotates_named_ports_and_retains_authored_routes(tmp_path):
    from playwright.sync_api import sync_playwright

    diagram = de.Diagram([
        de.Node("rig", "Rig", de.NodeParams(x=100, y=80, width=280, height=190, shape="group")),
        de.Node(2, "Carriage", de.NodeParams(x=20, y=25, width=150, height=100, shape="group", parent="rig")),
        de.Node("2", "Instrument", de.NodeParams(x=12, y=17, width=80, height=50, parent=2),
                ports=[de.Port("out", side="right", offset=.25, direction="output")]),
        de.Node("meter", "Meter", de.NodeParams(x=720, y=190, width=160, height=92),
                ports=[de.Port("in", side="left", offset=.75, direction="input")]),
    ], [de.Edge("flow", "2", "meter", EdgeParams=de.EdgeParams(
        routing="orthogonal", source_port="out", target_port="in", waypoints=[(490, 210)]))])
    tracks = [
        de.MotionTrack("node", "rig", "rotation", [de.MotionKeyframe(0, 0), de.MotionKeyframe(1, 90)]),
        de.MotionTrack("node", "rig", "scale", [de.MotionKeyframe(0, 1), de.MotionKeyframe(1, 1.5)]),
        de.MotionTrack("node", 2, "rotation", [de.MotionKeyframe(0, 0), de.MotionKeyframe(1, -30)]),
        de.MotionTrack("node", 2, "y", [de.MotionKeyframe(0, 25), de.MotionKeyframe(1, 45)]),
        de.MotionTrack("edge", "flow", "waypoints",
                       [de.MotionKeyframe(0, [(490, 210)]), de.MotionKeyframe(1, [(530, 244)])]),
    ]
    animated = de.WithMotion(diagram, de.MotionTimeline(1, tracks))
    assert de.Open(de.Save(animated, tmp_path / "native.diagram.json")) == animated
    output = Path(de.Export(animated, tmp_path / "rig.html", mode="reader"))

    def transform(point, origin, center, angle, scale):
        vector = complex(*point)-complex(*center)
        rotation = complex(math.cos(math.radians(angle)), math.sin(math.radians(angle)))
        result = complex(*origin)+complex(*center)+scale*rotation*vector
        return result.real, result.imag

    with sync_playwright() as playwright, playwright.chromium.launch(
            headless=True, channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"]) as browser:
        page = browser.new_page(viewport={"width": 1100, "height": 850})
        page.goto(output.as_uri())
        page.get_by_role("button", name="Motion", exact=True).click()
        mount = page.locator("[data-de-mount]")
        page.wait_for_function("Boolean(document.querySelector('[data-de-mount]').diagramEngine.SeekMotion)")
        for time in (0, .5, 1):
            mount.evaluate("(root,time) => root.diagramEngine.SeekMotion(time)", time)
            inner = transform((12 + 80, 17 + .25*50), (20, 25+20*time), (75, 50), -30*time, 1)
            expected = transform(inner, (100, 80), (140, 95), 90*time, 1+.5*time)
            data = page.locator("svg[data-motion-time]").evaluate("""svg => {
                const path = svg.querySelector('[data-edge-id]');
                const first = path.getPointAtLength(0), last = path.getPointAtLength(path.getTotalLength());
                return {source:[first.x,first.y], target:[last.x,last.y], data:path.getAttribute('d')};
            }""")
            assert data["source"] == pytest.approx(expected, abs=.001)
            assert data["target"] == pytest.approx([720, 259], abs=.001)
            assert f"{490+40*time:g},{210+34*time:g}" in data["data"]
        assert mount.evaluate("(root) => root.diagramEngine.Save()") == animated
