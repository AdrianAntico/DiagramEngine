"""Validate the mechanical flagships independently of the expression formulas."""

from math import atan2, cos, hypot, radians, sin, sqrt
from pathlib import Path
import json
import os
import runpy
import subprocess

import pytest

from diagramengine import Code, EvaluateMotion, Open, Save


@pytest.fixture(scope="module")
def studies():
    script = Path(__file__).parents[1] / "examples" / "engine-motion.py"
    example = runpy.run_path(str(script))
    return {name: example[name]() for name in ("single_cylinder", "ls1_v8")}


def pose(document, time, speed=15, cam_offset=0):
    receipt = EvaluateMotion(document, time, parameters={"rpm": speed, "cam-offset": cam_offset})
    return {(change["target"], change["property"]): change for change in receipt["changes"]}


def value(sample, identity, prop):
    return sample[identity, prop]["value"]


def nodes_by_id(document):
    return {node["id"]: node["NodeParams"] for node in document["nodes"]}


def mechanism(sample, layout, name, scale):
    """Recover joint centres from the editable geometry boxes and narrow paths."""
    shaft = layout[f"{name}.shaft"]
    crank = (
        value(sample, f"{name}.crankpin", "x") + 6 * scale,
        value(sample, f"{name}.crankpin", "y") + 6 * scale,
    )
    piston = (shaft["x"] + 6 * scale, value(sample, f"{name}.piston", "y") + 23.1 * scale)
    return (shaft["x"] + 6 * scale, shaft["y"] + 6 * scale), crank, piston


def check_fixed_bearings(sample, first, layout, name, scale):
    axis, crank, piston = mechanism(sample, layout, name, scale)
    assert hypot(crank[0] - axis[0], crank[1] - axis[1]) / scale == pytest.approx(46, abs=1e-10)
    assert hypot(crank[0] - piston[0], crank[1] - piston[1]) / scale == pytest.approx(154.8892, abs=1e-10)
    assert piston[0] == axis[0] and piston[1] < crank[1]

    rod_record = layout[f"{name}.rod"]
    center = (value(sample, f"{name}.rod", "x") + rod_record["width"] / 2,
              value(sample, f"{name}.rod", "y") + rod_record["height"] / 2)
    _, rest_crank, rest_piston = mechanism(first, layout, name, scale)
    angle = atan2(rest_crank[1] - rest_piston[1], rest_crank[0] - rest_piston[0])
    angle += radians(value(sample, f"{name}.rod", "rotation"))
    radius = 154.8892 * scale / 2
    dx, dy = radius * cos(angle), radius * sin(angle)
    assert (center[0] + dx, center[1] + dy) == pytest.approx(crank, abs=1e-10)
    assert (center[0] - dx, center[1] - dy) == pytest.approx(piston, abs=1e-10)
    return piston[1]


def test_single_cylinder_geometry_valves_and_crank_speed(studies):
    doc = studies["single_cylinder"]
    layout = nodes_by_id(doc)
    first = pose(doc, 0)
    top = check_fixed_bearings(first, first, layout, "mono", 1.16)
    positions = []
    phases = ("Intake", "Compression", "Power", "Exhaust")
    for time in (0, .19, 1, 2, 2.43, 3, 4, 5, 6, 7, 7.94, 8):
        sample = pose(doc, time)
        positions.append(check_fixed_bearings(sample, first, layout, "mono", 1.16))
        assert value(sample, "live.stroke", "label") == phases[int(time // 2) % 4]
        assert value(sample, "live.angle", "value") == pytest.approx(90 * time % 720, abs=1e-10)
        assert value(sample, "live.travel", "value") == pytest.approx((positions[-1] - top) / 1.16, abs=1e-9)
        active_intake = 0 < time < 2
        active_exhaust = 6 < time < 8
        for name, active in [("mono.intake", active_intake), ("mono.exhaust", active_exhaust)]:
            lift = value(sample, name, "y") - layout[name]["y"]
            assert (lift > 1e-10) == active
            assert 0 <= lift <= 1.16 * 9 + 1e-10
    assert (max(positions) - min(positions)) / 1.16 == pytest.approx(92, abs=1e-10)
    assert positions[0] == positions[-1]
    held = pose(doc, 1)
    for rpm in (5, 37, 650, 2400):
        edited = pose(doc, 1, speed=rpm)
        assert {key: change for key, change in edited.items() if key != ("live.rpm", "value")} == {
            key: change for key, change in held.items() if key != ("live.rpm", "value")
        }
        assert value(edited, "live.rpm", "value") == rpm
        assert value(pose(doc, 8, speed=rpm), "live.angle", "value") == 0


def center(record):
    return record["x"] + record["width"] / 2, record["y"] + record["height"] / 2


def animated_center(sample, identity, geometry):
    return (value(sample, identity, "x") + geometry["width"] / 2,
            value(sample, identity, "y") + geometry["height"] / 2)


def shared_pin(sample, layout, journal):
    identity = f"j{journal}.pin"
    pin = layout[identity]
    # Read the center of the painted pin rather than its padded node box.
    arguments = [float(token) for token in pin["path"].split() if token not in {"M", "L", "C", "Z"}]
    offsets = [(min(points) + max(points)) / 2 for points in (arguments[::2], arguments[1::2])]
    return (value(sample, identity, "x") + pin["width"] * offsets[0],
            value(sample, identity, "y") + pin["height"] * offsets[1])


def check_cutaway_pose(document, sample, time, rpm, cam_offset=0):
    layout = nodes_by_id(document)
    scale = .92
    radius = document["metadata"]["stroke_mm"] * scale / 2
    rod_length = document["metadata"]["rod_center_distance_mm"] * scale
    bore = (document["metadata"]["bore_mm"] - 3) * scale
    crank_offsets = (0, 90, 270, 180)
    local_starts = {1: 360, 8: 270, 7: 180, 2: 90, 6: 0, 5: 630, 4: 540, 3: 450}
    root_angle = 90 * time
    assert value(sample, "ls1.rpm", "value") == rpm
    assert value(sample, "ls1.angle", "value") == pytest.approx(root_angle % 720, abs=1e-10)
    for journal, crank_offset in enumerate(crank_offsets, 1):
        axis = center(layout[f"j{journal}.web"])
        pin = shared_pin(sample, layout, journal)
        angle = radians(root_angle + crank_offset + 45)
        assert pin == pytest.approx((axis[0] + radius * sin(angle), axis[1] - radius * cos(angle)), abs=1e-8)
        for number in (2 * journal - 1, 2 * journal):
            direction = 1 if number % 2 else -1
            nx, ny = direction / sqrt(2), -1 / sqrt(2)
            ux, uy = -ny, nx
            piston = f"c{number}.piston-assembly"
            wrist = animated_center(sample, piston, layout[piston])
            lateral = (wrist[0] - axis[0]) * ux + (wrist[1] - axis[1]) * uy
            assert lateral == pytest.approx(0, abs=1e-8)
            assert hypot(wrist[0] - pin[0], wrist[1] - pin[1]) == pytest.approx(rod_length, abs=1e-8)
            rod = f"c{number}.rod"
            mid = animated_center(sample, rod, layout[rod])
            assert mid == pytest.approx(tuple((a + b) / 2 for a, b in zip(wrist, pin)), abs=1e-8)
            rest_wrist = center(layout[piston])
            rest_rod = center(layout[rod])
            rest_angle = atan2(rest_rod[1] - rest_wrist[1], rest_rod[0] - rest_wrist[0])
            rod_angle = rest_angle + radians(value(sample, rod, "rotation"))
            assert (mid[0] + rod_length / 2 * cos(rod_angle),
                    mid[1] + rod_length / 2 * sin(rod_angle)) == pytest.approx(pin, abs=1e-8)

            chamber = f"c{number}.gas"
            surface = layout[chamber]
            vertices = value(sample, chamber, "vertices")
            top_left, top_right, bottom_right, bottom_left = [
                (surface["x"] + x * surface["width"], surface["y"] + y * surface["height"]) for x, y in vertices
            ]
            assert hypot(top_left[0] - top_right[0], top_left[1] - top_right[1]) == pytest.approx(bore, abs=1e-8)
            for x, y in (bottom_right, bottom_left):
                crown_distance = (x - wrist[0]) * nx + (y - wrist[1]) * ny
                assert crown_distance == pytest.approx(22 * scale, abs=1e-8)

            phase = (root_angle + local_starts[number]) % 720
            for valve, opening in (("intake", 0), ("exhaust", 540)):
                identity = f"c{number}.{valve}"
                actual = animated_center(sample, identity, layout[identity])
                rest = center(layout[identity])
                open_angle = (phase - opening - cam_offset) % 720
                rest_angle = (local_starts[number] - opening) % 720
                lift = 9 * scale * sin(radians(open_angle)) ** 2 if open_angle < 180 else 0
                rest_lift = 9 * scale * sin(radians(rest_angle)) ** 2 if rest_angle < 180 else 0
                assert actual == pytest.approx((rest[0] - nx * (lift - rest_lift),
                                               rest[1] - ny * (lift - rest_lift)), abs=1e-8)


def test_ls1_bank_pairing_and_actual_firing_order(studies):
    doc = studies["ls1_v8"]
    first = pose(doc, 0)
    # From Chevrolet's 2001 Corvette owner manual. Each sample arrives after
    # ignition by 18 degrees, so no assertion depends on a threshold tie.
    order = (1, 8, 7, 2, 6, 5, 4, 3)
    for index, firing in enumerate(order):
        sample = pose(doc, index + .2)
        active = [number for number in order if value(sample, f"event.{number}.lamp", "fill") == "#ffba68"]
        assert active == [firing]
        assert value(sample, f"c{firing}.stroke", "label") == "Power"
        check_cutaway_pose(doc, sample, index + .2, 15)
    last = pose(doc, 8)
    assert {key: row for key, row in last.items() if not key[0].startswith("flywheel.")} == {
        key: row for key, row in first.items() if not key[0].startswith("flywheel.")
    }
    assert value(last, "flywheel.spoke.0", "rotation") - value(first, "flywheel.spoke.0", "rotation") == 720


def test_ls1_changed_dimensions_and_live_parameters():
    build = runpy.run_path(str(Path(__file__).parents[1] / "examples" / "engine-motion.py"))["ls1_v8"]
    doc = build(bore_mm=87, stroke_mm=81, rod_mm=143, compression_ratio=9.1)
    for time in (.103, 2.275, 7.942):
        check_cutaway_pose(doc, pose(doc, time, speed=6500, cam_offset=-21), time, 6500, cam_offset=-21)
    slow = pose(doc, .715, speed=240)
    fast = pose(doc, .715, speed=6500)
    assert [key for key in slow if slow[key] != fast[key]] == [("ls1.rpm", "value")]


def test_v8_saved_native_and_generated_sources_preserve_motion(studies, tmp_path):
    document = studies["ls1_v8"]
    path = tmp_path / "eight.diagram.json"
    Save(document, path)
    assert Open(path) == document
    code = Code(document, language="python")
    scope = {}
    exec(compile(code, "<generated LS1>", "exec"), scope)
    assert scope["diagram"] == document
    assert pose(scope["diagram"], 5.5) == pose(document, 5.5)

    r_library = os.environ.get("DIAGRAMENGINE_R_LIBRARY")
    if r_library:
        rscript = os.environ.get("DIAGRAMENGINE_RSCRIPT", "Rscript")
        source, result = tmp_path / "v8.R", tmp_path / "receipt.json"
        reconstructed = tmp_path / "reconstructed.diagram.json"
        source.write_text(
            "args <- commandArgs(TRUE)\n.libPaths(c(args[1], .libPaths()))\n"
            "library(DiagramEngine)\n"
            + Code(document, language="r")
            + '\nstopifnot(isTRUE(all.equal(diagram, Open(args[2]), tolerance = 0)))\n'
              'Save(diagram, args[4])\n'
              'result <- EvaluateMotion(diagram, 5.5)\n'
              'jsonlite::write_json(result, args[3], auto_unbox = TRUE, digits = NA)\n',
            encoding="utf-8",
        )
        subprocess.run([rscript, "--vanilla", str(source), r_library, str(path), str(result), str(reconstructed)],
                       check=True, timeout=30)
        assert Open(reconstructed) == document
        r_receipt = json.loads(result.read_text(encoding="utf-8"))
        r_pose = {(change["target"], change["property"]): change for change in r_receipt["changes"]}
        expected = pose(document, 5.5, speed=800)
        assert r_pose.keys() == expected.keys()
        for key, change in r_pose.items():
            if type(change["value"]) in (int, float):
                assert change["value"] == pytest.approx(expected[key]["value"], abs=1e-10)
            elif key[1] == "vertices":
                for actual, point in zip(change["value"], expected[key]["value"], strict=True):
                    assert actual == pytest.approx(point, abs=1e-12)
            else:
                assert change["value"] == expected[key]["value"]
