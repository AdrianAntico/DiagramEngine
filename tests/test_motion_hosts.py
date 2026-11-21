"""Check workspace-native motion discovery and deterministic CLI/MCP sampling."""

import asyncio
import json
from math import cos, pi, sin
import os
import subprocess
import sys

import pytest

import diagramengine as de


def _scotch_yoke(path):
    native = de.Diagram(
        [de.Node(1, "Revolving crank pin"), de.Node("1", "Sliding yoke")],
        [de.Edge(1, 1, "1", "Crank drives yoke")], id="scotch-yoke",
    )
    angle = de.MotionExpression("signal", "encoder")
    radius = de.MotionExpression("parameter", "radius")
    travel = de.MotionExpression("mul", radius, de.MotionExpression("cos", angle))
    motion = de.MotionTimeline(
        duration=2,
        parameters=[de.MotionVariable("radius", 38, 20, 70, unit="px")],
        signals=[de.MotionSignal("encoder", [de.MotionKeyframe(0, 0), de.MotionKeyframe(1, pi / 2),
                                             de.MotionKeyframe(2, pi)])],
        events=[de.MotionEvent("quarter-turn", 1, "Supplied encoder reaches a quarter turn")],
        tracks=[
            de.MotionTrack("node", 1, "x", expression=de.RevoluteJoint(angle, 250, 160, radius)),
            de.MotionTrack("node", 1, "y", expression=de.RevoluteJoint(angle, 250, 160, radius, component="y")),
            de.MotionTrack("node", "1", "x", expression=de.PrismaticJoint(travel, 0, 250, 160)),
            de.MotionTrack("edge", 1, "stroke", expression="#346A91"),
        ],
    )
    native = de.WithMotion(native, motion)
    de.Save(native, path)
    return native


def _cli(folder, *args, ready=True):
    result = subprocess.run([sys.executable, "-m", "diagramengine", "--workspace", str(folder), *args],
                            capture_output=True, text=True, timeout=35)
    if ready:
        assert result.returncode == 0, result.stderr
        return json.loads(result.stdout)
    assert result.returncode == 1, result.stdout
    return json.loads(result.stderr)["error"]


def test_cli_reads_one_motion_section_and_samples_exact_typed_targets(tmp_path):
    native = _scotch_yoke(tmp_path / "yoke.diagram.json")
    info = _cli(tmp_path, "inspect-motion", "yoke.diagram.json", "--section", "signals")
    assert info["id"] == "scotch-yoke" and info["timeline"]["duration"] == 2
    assert info["counts"] == {"tracks": 4, "parameters": 1, "signals": 1, "events": 1}
    assert info["items"] == [{"name": "encoder", "interpolation": "linear", "keyframes": 3,
                             "first": 0, "last": 2}]

    at = ("evaluate-motion", "yoke.diagram.json", "--time", "0.5")
    first = _cli(tmp_path, *at, "--kind", "node", "--target", "1", "--limit", "1")
    second = _cli(tmp_path, *at, "--kind", "node", "--target", "1", "--offset", "1")
    slide = _cli(tmp_path, *at, "--kind", "node", "--target", '"1"')
    edge = _cli(tmp_path, *at, "--kind", "edge", "--target", "1")
    assert first["count"] == 2 and first["nextOffset"] == 1
    assert second["count"] == 2 and second["nextOffset"] is None
    assert first["items"][0]["target"] == 1 and first["items"][0]["value"] == pytest.approx(250 + 38 * cos(pi/4))
    assert second["items"][0]["property"] == "y" and second["items"][0]["value"] == pytest.approx(160 + 38 * sin(pi/4))
    assert slide["items"][0]["target"] == "1" and slide["items"][0]["value"] == first["items"][0]["value"]
    assert edge["items"] == [{"kind": "edge", "target": 1, "property": "stroke", "value": "#346A91"}]
    reached = _cli(tmp_path, "evaluate-motion", "yoke.diagram.json", "--time", "1", "--section", "events")
    assert reached["items"][0]["name"] == "quarter-turn"

    sample = _cli(tmp_path, *at, "--parameters", '{"radius":64}', "--signals", json.dumps({"encoder": pi/3}),
                  "--output", "sample.json")
    path = tmp_path / sample["output"]
    assert "items" not in sample and sample["counts"] == {"changes": 4, "events": 0}
    expected = de.EvaluateMotion(native, .5, parameters={"radius": 64}, signals={"encoder": pi/3})
    assert json.loads(path.read_text("utf-8")) == {"id": "scotch-yoke", **expected}
    assert expected["changes"][2]["value"] == pytest.approx(282)
    before = path.read_bytes()
    assert "new motion sample file" in _cli(tmp_path, *at, "--output", path.name, ready=False)
    assert path.read_bytes() == before
    assert "escapes" in _cli(tmp_path, *at, "--output", "../outside-sample.json", ready=False)
    assert "finite" in _cli(tmp_path, *at, "--signals", '{"encoder":true}', ready=False)
    assert "original string or integer identity" in _cli(tmp_path, *at, "--kind", "node", "--target", "true", ready=False)


def test_motion_page_respects_the_inline_byte_budget(tmp_path):
    rows = [de.Node(f"n{index}", "Label") for index in range(6)]
    shorthand = "\U0001f4a1" * 400
    tracks = [de.MotionTrack("node", row["id"], "label", interpolation="step",
                            keyframes=[de.MotionKeyframe(0, shorthand)]) for row in rows]
    model = de.WithMotion(de.Diagram(rows, id="motion-labels"), de.MotionTimeline(1, tracks=tracks))
    de.Save(model, tmp_path / "labels.json")
    first = _cli(tmp_path, "evaluate-motion", "labels.json", "--time", "0", "--limit", "32")
    assert first["count"] == 6 and 0 < first["nextOffset"] < 6
    assert len(json.dumps(first["items"], ensure_ascii=True)) <= 16_384
    second = _cli(tmp_path, "evaluate-motion", "labels.json", "--time", "0",
                  "--offset", str(first["nextOffset"]))
    assert [row["target"] for row in first["items"] + second["items"]] == [row["id"] for row in rows]
    assert second["nextOffset"] is None


def test_motion_commands_refuse_absent_timeline_and_invalid_timeline_shape(tmp_path):
    path = tmp_path / "static.diagram.json"
    de.Save(de.Diagram([de.Node("n", "Static")]), path)
    assert "no motion timeline" in _cli(tmp_path, "inspect-motion", path.name, ready=False)
    malformed = de.Open(path)
    malformed["metadata"]["diagramEngineMotion"] = {"tracks": []}
    path.write_text(json.dumps(malformed), "utf-8")
    assert "Invalid native motion timeline" in _cli(tmp_path, "inspect-motion", path.name, ready=False)


def test_real_mcp_motion_tools_preserve_typed_scope_and_workspace(tmp_path):
    mcp = pytest.importorskip("mcp")
    from mcp.client.stdio import stdio_client

    path = tmp_path / "yoke.diagram.json"
    _scotch_yoke(path)
    original = path.read_bytes()

    async def check():
        parameters = mcp.StdioServerParameters(
            command=sys.executable, args=["-m", "diagramengine", "--workspace", str(tmp_path), "mcp"],
            env=dict(os.environ),
        )
        async with mcp.Client(stdio_client(parameters, errlog=sys.stderr), read_timeout_seconds=30) as client:
            actions = {tool.name for tool in (await client.list_tools()).tools}
            assert {"diagram_inspect_motion", "diagram_evaluate_motion"} <= actions
            page = await client.call_tool("diagram_inspect_motion", {
                "document": path.name, "kind": "node", "target": "1",
            })
            assert not page.is_error, page.content
            assert page.structured_content["items"] == [
                {"kind": "node", "target": "1", "property": "x", "driver": "expression", "keyframes": 0}
            ]
            sample = await client.call_tool("diagram_evaluate_motion", {
                "document": path.name, "time": 0.5, "parameters": {"radius": 64},
                "signals": {"encoder": pi / 3}, "kind": "node", "target": "1", "output": "one.json",
            })
            assert not sample.is_error, sample.content
            assert sample.structured_content == {"id": "scotch-yoke", "time": .5,
                                                 "counts": {"changes": 1, "events": 0}, "output": "one.json"}
            saved = json.loads((tmp_path / "one.json").read_text("utf-8"))
            assert saved["changes"][0]["target"] == "1" and saved["changes"][0]["value"] == pytest.approx(282)
            for options, reason in (
                ({"output": path.name}, "new motion sample file"),
                ({"output": "../outside-sample.json"}, "escapes"),
                ({"document": "../elsewhere.diagram.json"}, "escapes"),
                ({"kind": "edge", "target": "1"}, "target '1' is absent"),
            ):
                failure = await client.call_tool("diagram_evaluate_motion", {
                    "document": path.name, "time": .5, **options,
                })
                assert failure.is_error and reason in str(failure.content)
    asyncio.run(check())
    assert path.read_bytes() == original
