"""Check native joints against independently calculated planar geometry."""

import cmath
import json
import math
import os
import shutil
from struct import unpack
import subprocess

import pytest

import diagramengine as de


def motion_document(channels, parameters=()):
    nodes = [de.Node(channel, channel) for channel in channels]
    tracks = [de.MotionTrack("node", name, "value", expression=expression)
              for name, expression in channels.items()]
    return de.WithMotion(de.Diagram(nodes), de.MotionTimeline(7, tracks, parameters=parameters))


def values(document, time, parameters=None):
    return {change["target"]: change["value"]
            for change in de.EvaluateMotion(document, time, parameters)["changes"]}


def test_revolute_fixed_and_prismatic_share_a_rigid_frame():
    theta = de.MotionExpression("time")
    offset = de.MotionExpression("parameter", "travel")
    anchor = [12.75, -7.625]
    revolve = [de.RevoluteJoint(theta, *anchor, 3.5, -.625, component=axis)
               for axis in ("x", "y")]
    document = motion_document({
        "pivot_x": revolve[0],
        "pivot_y": revolve[1],
        "child_x": de.FixedJoint(*revolve, theta, -.4, 2.7, component="x"),
        "child_y": de.FixedJoint(*revolve, theta, -.4, 2.7, component="y"),
        "child_heading": de.FixedJoint(*revolve, theta, -.4, 2.7, -.2, component="rotation"),
        "slide_x": de.PrismaticJoint(offset, theta, *revolve, component="x"),
        "slide_y": de.PrismaticJoint(offset, theta, *revolve, component="y"),
    }, [de.MotionVariable("travel", 0, -15, 15)])

    for time, travel in [(0, -4.75), (.54321, 2.25), (math.pi, 0), (6.9988, 13.125)]:
        got = values(document, time, {"travel": travel})
        rotation = cmath.exp(1j*time)
        pivot = complex(*anchor) + complex(3.5, -.625)*rotation
        child = pivot + complex(-.4, 2.7)*rotation
        slide = pivot + travel*rotation
        assert complex(got["pivot_x"], got["pivot_y"]) == pytest.approx(pivot)
        assert complex(got["child_x"], got["child_y"]) == pytest.approx(child)
        assert got["child_heading"] == pytest.approx(time-.2)
        assert complex(got["slide_x"], got["slide_y"]) == pytest.approx(slide)
        assert abs(slide-pivot) == pytest.approx(abs(travel))


def test_four_bar_solves_both_branches_at_arbitrary_times_and_new_lengths(tmp_path):
    clock = de.MotionExpression("time")
    crank = de.MotionExpression("parameter", "crank")
    components = ("crank_pin_x", "crank_pin_y", "rocker_pin_x", "rocker_pin_y",
                  "coupler_angle", "rocker_angle")
    document = motion_document({
        f"{branch}-{part}": de.FourBar(clock, .5, crank, .6, .5, branch, part)
        for branch in ("open", "crossed") for part in components
    }, [de.MotionVariable("crank", .2, .1, .28)])
    restored = de.Open(de.Save(document, tmp_path / "native.json"))
    assert restored == document

    for t, crank_length in [(0, .2), (.3319, .12), (2.356194490192345, .2), (5.338, .275)]:
        got = values(restored, t, {"crank": crank_length})
        for assembly, sign in (("open", 1), ("crossed", -1)):
            ax, ay, bx, by, coupler, rocker = [got[f"{assembly}-{part}"] for part in components]
            center, crank_pin, rocker_pin = .5, complex(ax, ay), complex(bx, by)
            delta = rocker_pin-crank_pin
            assert crank_pin == pytest.approx(crank_length*cmath.exp(1j*t), abs=3e-16)
            assert abs(delta) == pytest.approx(.6, abs=3e-16)
            assert abs(rocker_pin-center) == pytest.approx(.5, abs=3e-16)
            assert cmath.phase(delta) == pytest.approx(coupler, abs=4e-16)
            assert cmath.phase(rocker_pin-center) == pytest.approx(rocker, abs=4e-16)
            assert sign*((center-crank_pin).conjugate()*delta).imag > 0
        if t == 2.356194490192345:
            assert got["open-rocker_pin_x"] == pytest.approx(.3549455719471757, abs=4e-16)
            assert got["open-rocker_pin_y"] == pytest.approx(.4784968264286275, abs=4e-16)


def test_four_bar_tangency_and_impossible_pose():
    for branch in ("open", "crossed"):
        expression = de.FourBar(0, 3, 1, 1, 1, branch, "rocker_pin_x")
        assert values(motion_document({"tangent": expression}), 0)["tangent"] == 2
    with pytest.raises(ValueError, match="four-bar cannot close"):
        motion_document({"unreachable": de.FourBar(0, 4, 1, 1, 1)})
    with pytest.raises(ValueError, match="four positive link lengths"):
        motion_document({"nonpositive": de.FourBar(0, 3, 1, 0, 1)})
    with pytest.raises(ValueError, match="rocker pivot coincide"):
        motion_document({"coincident": de.FourBar(0, 1, 1, 1, 1)})
    with pytest.raises(ValueError, match="unknown operation"):
        motion_document({"invalid": de.PrismaticJoint(1, 0, 0, 0, "height")})
    with pytest.raises(ValueError, match="unknown operation"):
        motion_document({"invalid": de.FourBar(0, 3, 1, 1, 1, "automatic")})
    document = motion_document({"partial": de.FourBar(de.MotionExpression("time"), 2.5, 1, 1, 1)})
    with pytest.raises(ValueError, match="four-bar cannot close"):
        values(document, math.pi)


def test_continuous_geometry_tracks_preserve_polygon_bounds():
    expression = de.MotionExpression
    shape = de.NodeParams(shape="polygon", vertices=[(.1, .1), (.25, .2), (.1, .6)])
    diagram = de.Diagram([de.Node("profile", "Moving outline", shape)])

    def with_vertices(program):
        track = de.MotionTrack("node", "profile", "vertices", expression=program)
        return de.WithMotion(diagram, de.MotionTimeline(1, [track]))

    time = .234567
    profile = with_vertices(expression("points", .1, .1, expression("add", .25, expression("time")),
                                       .2, .1, .6))
    assert values(profile, time)["profile"] == [[.1, .1], [.25+time, .2], [.1, .6]]
    with pytest.raises(ValueError, match="outside its supported range"):
        values(profile, .8)
    with pytest.raises(ValueError, match="nonzero area"):
        with_vertices(expression("points", .1, .1, .2, .2, .3, .3))
    with pytest.raises(ValueError, match="unknown operation"):
        with_vertices(expression("points", .1, .1, .2, .2, .4))


@pytest.mark.skipif(not os.getenv("DIAGRAMENGINE_R_LIBRARY") or not shutil.which("Rscript"),
                    reason="requires an installed R DiagramEngine library")
def test_native_constraints_installed_r_python_parity(tmp_path):
    script = tmp_path / "constraints.R"
    script.write_text("""
library(DiagramEngine, lib.loc = Sys.getenv("DIAGRAMENGINE_R_LIBRARY"))
clock <- MotionExpression("time")
channels <- list(fixed=FixedJoint(2, 3, clock, 4, 5, .375, "rotation"),
                 hinge=RevoluteJoint(clock, 2, 3, 4, 5, "x"),
                 slide=PrismaticJoint(-.6, clock, 2, 3, "y"),
                 linkage=FourBar(clock, .5, .2, .6, .5, "crossed", "rocker_pin_y"))
stopifnot(all(c("FixedJoint", "RevoluteJoint", "PrismaticJoint", "FourBar") %in% names(Discover())))
tracks <- lapply(names(channels), function(id)
    MotionTrack("node", id, "value", expression=channels[[id]]))
project <- WithMotion(Diagram(lapply(names(channels), function(id) Node(id, id))),
                      MotionTimeline(7, tracks))
path <- commandArgs(TRUE)[[1]]
Save(project, path)
pose <- EvaluateMotion(Open(path), .3319)
writeBin(vapply(pose$changes, function(track) track$value, 0.0),
         commandArgs(TRUE)[[2]], size=8L, endian="little")
cat(jsonlite::toJSON(pose$changes, auto_unbox=TRUE, digits=NA))
""", encoding="utf-8")
    native_path = tmp_path / "constraints.json"
    values_path = tmp_path / "constraints.f64"
    run = subprocess.run(["Rscript", str(script), str(native_path), str(values_path)], capture_output=True,
                         text=True, encoding="utf-8", timeout=25, check=True)
    clock = de.MotionExpression("time")
    document = motion_document({
        "fixed": de.FixedJoint(2, 3, clock, 4, 5, .375, "rotation"),
        "hinge": de.RevoluteJoint(clock, 2, 3, 4, 5, "x"),
        "slide": de.PrismaticJoint(-.6, clock, 2, 3, "y"),
        "linkage": de.FourBar(clock, .5, .2, .6, .5, "crossed", "rocker_pin_y"),
    })
    reopened = de.Open(native_path)
    assert reopened["metadata"]["diagramEngineMotion"] == document["metadata"]["diagramEngineMotion"]
    expected = de.EvaluateMotion(reopened, .3319)["changes"]
    observed = json.loads(run.stdout)
    assert [row["target"] for row in expected] == [row["target"] for row in observed]
    assert tuple(row["value"] for row in expected) == unpack("<" + "d"*len(observed), values_path.read_bytes())
    assert {name for name in de.Discover() if name.endswith("Joint") or name == "FourBar"} >= {
        "FixedJoint", "RevoluteJoint", "PrismaticJoint", "FourBar"}
