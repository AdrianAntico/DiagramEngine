"""Check attached orthogonal routes against their rendered motion poses."""

from importlib.util import find_spec
import math
import os
from pathlib import Path

import diagramengine as de
import pytest


def routing_study():
    nodes = [
        de.Node(1, "Feed valve", de.NodeParams(x=40, y=75, width=150, height=54),
                ports=[de.Port("out", side="right", direction="output")]),
        de.Node("1", "Analyzer", de.NodeParams(x=665, y=75, width=156, height=54),
                ports=[de.Port("in", side="left", direction="input")]),
        de.Node("shutter", "Moving gate", de.NodeParams(x=378, y=166, width=105, height=78)),
        de.Node("pump", "Mobile sampler", de.NodeParams(x=55, y=337, width=160, height=60),
                ports=[de.Port("out", side="right", direction="output")]),
        de.Node("cabinet", "Equipment", de.NodeParams(x=375, y=315, width=110, height=104)),
        de.Node("meter", "Controller", de.NodeParams(x=665, y=343, width=156, height=54),
                ports=[de.Port("in", side="left", direction="input")]),
        de.Node("probe", "Probe", de.NodeParams(x=40, y=517, width=150, height=54),
                ports=[de.Port("out", side="right", direction="output")]),
        de.Node("station", "Service panel", de.NodeParams(x=665, y=517, width=156, height=54),
                ports=[de.Port("in", side="left", direction="input")]),
    ]
    edges = [
        de.Edge(1, 1, "1", "Purge line", de.EdgeParams(
            routing="orthogonal", source_port="out", target_port="in"), de.EdgeStyleParams(width=3)),
        de.Edge("1", "pump", "meter", "Measurement feed", de.EdgeParams(
            routing="orthogonal", source_port="out", target_port="in"), de.EdgeStyleParams(width=3)),
        de.Edge("service", "probe", "station", "Authored bypass", de.EdgeParams(
            routing="orthogonal", source_port="out", target_port="in", waypoints=[(334, 470), (562, 470)])),
    ]
    tracks = [
        de.MotionTrack("node", "shutter", "y", [de.MotionKeyframe(0, 166), de.MotionKeyframe(1, 57)]),
        de.MotionTrack("node", "shutter", "opacity", [de.MotionKeyframe(0, 1), de.MotionKeyframe(1, 1),
            de.MotionKeyframe(1.4, 0), de.MotionKeyframe(2, 0)], interpolation="step"),
        de.MotionTrack("node", "pump", "y", [de.MotionKeyframe(0, 337), de.MotionKeyframe(1, 343),
            de.MotionKeyframe(2, 378)]),
    ]
    return de.WithMotion(de.Diagram(nodes, edges, title="Routing around moving equipment"),
                         de.MotionTimeline(2, tracks))


def render_pose(picture):
    return picture.evaluate("""svg => {
        const lookup = (attribute, id) => [...svg.querySelectorAll('['+attribute+']')].find(
            el => JSON.parse(el.getAttribute(attribute)) === id);
        const bounds = id => {
            const node = lookup('data-node-id', id);
            const rect = node.querySelector('rect');
            const matrix = node.transform.baseVal.consolidate().matrix;
            const box = rect.getBBox(), points = [[box.x,box.y],[box.x+box.width,box.y],
                [box.x,box.y+box.height],[box.x+box.width,box.y+box.height]]
                .map(p=>new DOMPoint(...p).matrixTransform(matrix));
            return {left:Math.min(...points.map(p=>p.x)), right:Math.max(...points.map(p=>p.x)),
                top:Math.min(...points.map(p=>p.y)), bottom:Math.max(...points.map(p=>p.y))};
        };
        const route = (id, obstacle) => {
            const path = lookup('data-edge-id', id), length = path.getTotalLength();
            const point = t => {
                const p = path.getPointAtLength(t*length);
                return [p.x,p.y];
            };
            const box = obstacle ? bounds(obstacle) : null;
            const collisions = box ? Array.from({length:401}, (_,i)=>point(i/400)).filter(
                ([x,y]) => x>box.left && x<box.right && y>box.top && y<box.bottom).length : 0;
            return {path:path.getAttribute('d'), head:point(0), tail:point(1), length, collisions};
        };
        const caption = lookup('data-edge-label-id', 1);
        const plate = caption.querySelector('rect');
        const local = new DOMPoint(plate.x.baseVal.value + plate.width.baseVal.value / 2,
            plate.y.baseVal.value + plate.height.baseVal.value / 2);
        const center = new DOMPoint(local.x,local.y).matrixTransform(caption.transform.baseVal.consolidate()?.matrix ?? new DOMMatrix());
        return {purge:route(1,'shutter'), feed:route('1','cabinet'), service:route('service'),
            purgeCaption:[center.x,center.y], shutterOpacity:+lookup('data-node-id','shutter').getAttribute('opacity')};
    }""")


@pytest.mark.skipif(find_spec("playwright") is None or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="requires opted-in installed headless browser")
def test_motion_routes_follow_moving_obstacles_and_named_endpoints(tmp_path):
    from playwright.sync_api import sync_playwright

    native = routing_study()
    output = Path(de.Export(native, tmp_path / "case.html", mode="reader"))
    with sync_playwright() as playwright, playwright.chromium.launch(
            headless=True, channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"]) as browser:
        page = browser.new_page(viewport={"width": 1180, "height": 950})
        page.goto(output.as_uri())
        page.get_by_role("button", name="Motion", exact=True).click()
        mount, picture = page.locator("[data-de-mount]"), page.locator("svg[data-motion-time]")
        page.wait_for_function("Boolean(document.querySelector('[data-de-mount]').diagramEngine.SeekMotion)")
        data = {}
        for time in (0, .29, .63, 1, 1.48, 1, 0):
            mount.evaluate("(root,time) => root.diagramEngine.SeekMotion(time)", time)
            exact = render_pose(picture)
            if time in data:
                assert exact == data[time]
            data[time] = exact
            assert exact["purge"]["head"] == pytest.approx([190, 102], abs=.001)
            assert exact["purge"]["tail"] == pytest.approx([665, 102], abs=.001)
            sampler_y = 337 + 6*time if time <= 1 else 343 + 35*(time-1)
            assert exact["feed"]["head"] == pytest.approx([215, sampler_y+30], abs=.001)
            assert exact["feed"]["tail"] == pytest.approx([665, 370], abs=.001)
            assert exact["feed"]["collisions"] == 0
            assert exact["service"]["path"] == data[0]["service"]["path"]
            if exact["shutterOpacity"]:
                assert exact["purge"]["collisions"] == 0
        assert data[0]["purge"]["path"] == data[1.48]["purge"]["path"]
        assert data[1]["purge"]["length"] > data[0]["purge"]["length"]
        assert math.dist(data[1]["purgeCaption"], data[0]["purgeCaption"]) > 25
        assert mount.evaluate("(root) => root.diagramEngine.Save()") == native
        svg = mount.evaluate("(root) => root.diagramEngine.MotionFrameSVG()")
        assert data[0]["purge"]["path"] in svg


@pytest.mark.skipif(find_spec("playwright") is None or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="requires opted-in installed headless browser")
def test_rotated_port_leaves_its_projected_owner_before_turning(tmp_path):
    from playwright.sync_api import sync_playwright

    diagram = de.Diagram([
        de.Node("source", "Rotating sensor", de.NodeParams(x=80, y=120, width=200, height=140),
                ports=[de.Port("out", side="right", direction="output")]),
        de.Node("target", "Receiver", de.NodeParams(x=720, y=330, width=150, height=60),
                ports=[de.Port("in", side="left", direction="input")]),
    ], [de.Edge("signal", "source", "target", EdgeParams=de.EdgeParams(
        routing="orthogonal", source_port="out", target_port="in"))])
    turn = de.MotionTrack("node", "source", "rotation", [
        de.MotionKeyframe(0, 0), de.MotionKeyframe(1, 35)])
    native = de.WithMotion(diagram, de.MotionTimeline(1, [turn]))
    output = Path(de.Export(native, tmp_path / "rotation.html", mode="reader"))
    with sync_playwright() as playwright, playwright.chromium.launch(
            headless=True, channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"]) as browser:
        page = browser.new_page(viewport={"width": 1080, "height": 870})
        page.goto(output.as_uri())
        page.get_by_role("button", name="Motion", exact=True).click()
        page.wait_for_function("Boolean(document.querySelector('[data-de-mount]').diagramEngine.SeekMotion)")
        page.locator("[data-de-mount]").evaluate("(root)=>root.diagramEngine.SeekMotion(1)")
        path = page.locator("svg[data-motion-time] path[data-edge-id]").get_attribute("d")
    points = [tuple(map(float, point.split(","))) for point in path.split()[1::2]]
    angle = math.radians(35)
    out = (180+100*math.cos(angle), 190+100*math.sin(angle))
    padded_right = out[0]+70*math.sin(angle)+8
    assert points[0] == pytest.approx(out, abs=.001)
    assert points[-1] == pytest.approx((720, 360), abs=.001)
    first_turn = next(a for a, b in zip(points, points[1:]) if abs(a[1]-b[1]) > .001)
    assert first_turn[0] >= padded_right
