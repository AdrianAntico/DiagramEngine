"""Animate the open assembly from the University of Almería four-bar exercise."""

import argparse
from math import pi
from pathlib import Path

from diagramengine import (
    Code, Diagram, Edge, EdgeParams, EdgeStyleParams, EditorParams, Export, MotionEvent,
    MotionExpression, MotionKeyframe, MotionSignal, MotionTimeline, MotionTrack, MotionVariable,
    Node, NodeParams, NodeStyleParams, Save, ThemeParams, WithMotion,
)


REFERENCE = "https://ingmec.ual.es/tmm/L02_05_example1.html"
GROUND, CRANK, COUPLER, ROCKER, PROBE = .5, .2, .6, .5, .4
ORIGIN_X, ORIGIN_Y, PIXELS_PER_METER = 259, 351, 500
JOINT_RADIUS = 18
PUBLISHED_DEGREES = 135
START_POSE = {
    "A": (-0.1414213562373095, 0.14142135623730953),
    "B": (0.3549455719471757, 0.4784968264286275),
    "C": (0.03279773330305799, 0.5014876124176484),
    "O2": (0., 0.),
    "O4": (GROUND, 0.),
}

INK = "#172D40"
SECONDARY = "#435C73"
CRANK_COLOR = "#A14319"
COUPLER_COLOR = "#126676"
ROCKER_COLOR = "#574382"
PROBE_COLOR = "#345E39"


def linkage_coordinates(angle):
    """Build the open assembly's circle-intersection equations."""
    op = MotionExpression
    ax = op("mul", CRANK, op("cos", angle))
    ay = op("mul", CRANK, op("sin", angle))
    dx, dy = op("sub", GROUND, ax), op("neg", ay)
    distance_squared = op("add", op("mul", dx, dx), op("mul", dy, dy))
    along = op("div", op("add", distance_squared, COUPLER ** 2 - ROCKER ** 2),
               op("mul", 2., distance_squared))
    across = op("sqrt", op("sub", op("div", COUPLER ** 2, distance_squared), op("mul", along, along)))
    bx = op("sub", op("add", ax, op("mul", along, dx)), op("mul", across, dy))
    by = op("add", op("add", ay, op("mul", along, dy)), op("mul", across, dx))
    coupler_angle = op("atan2", op("sub", by, ay), op("sub", bx, ax))
    probe_angle = op("add", coupler_angle, pi / 6)
    cx = op("add", ax, op("mul", PROBE, op("cos", probe_angle)))
    cy = op("add", ay, op("mul", PROBE, op("sin", probe_angle)))
    rocker_angle = op("atan2", by, op("sub", bx, GROUND))
    return {"A": (ax, ay), "B": (bx, by), "C": (cx, cy)}, rocker_angle


def linkage_motion():
    """Return one native document with prepared drive samples and a calibration control."""
    op = MotionExpression
    drive = MotionSignal("crank-encoder", tuple(
        MotionKeyframe(t, PUBLISHED_DEGREES + 90 * t) for t in range(5)
    ))
    physical_degrees = op("add", op("signal", "crank-encoder"), op("parameter", "zero-offset"))
    angle = op("mul", pi / 180, physical_degrees)
    coordinates, rocker_angle = linkage_coordinates(angle)
    tracks = []
    for identity, (x, y) in coordinates.items():
        tracks.extend((
            MotionTrack("node", identity, "x",
                        expression=op("add", ORIGIN_X - JOINT_RADIUS, op("mul", PIXELS_PER_METER, x))),
            MotionTrack("node", identity, "y",
                        expression=op("sub", ORIGIN_Y - JOINT_RADIUS, op("mul", PIXELS_PER_METER, y))),
        ))
    for identity, expression, precision, suffix in (
            ("input-value", op("mod", physical_degrees, 360.), 1, "°"),
            ("output-value", op("mul", 180 / pi, rocker_angle), 2, "°"),
            ("probe-x-value", coordinates["C"][0], 4, " m"),
            ("probe-y-value", coordinates["C"][1], 4, " m")):
        tracks.append(MotionTrack("node", identity, "value", expression=expression,
                                  decimals=precision, suffix=suffix))

    def note(identity, label, x, y, width, height, *, size=15, fill="#F4F7FA",
             text=INK, border="#F4F7FA", weight=650):
        return Node(identity, label, NodeParams(x=x, y=y, width=width, height=height, shape="rectangle"),
                    NodeStyleParams(fill=fill, color=text, border_color=border, border_width=0,
                                    font_size=size, font_weight=weight, shadow=False))

    def joint(identity, point, outline):
        x, y = point
        return Node(
            identity, identity,
            NodeParams(x=ORIGIN_X + PIXELS_PER_METER*x - JOINT_RADIUS,
                       y=ORIGIN_Y - PIXELS_PER_METER*y - JOINT_RADIUS,
                       width=2*JOINT_RADIUS, height=2*JOINT_RADIUS, shape="ellipse", z_index=2),
            NodeStyleParams(fill="#FFFFFF", color=INK, border_color=outline,
                            border_width=2, font_size=9 if identity.startswith("O") else 14, shadow=False),
            metadata={"joint": identity, "units": "m"},
        )

    def link(identity, source, target, label, color, width, length=None, *, dashed=False, x=0, y=0):
        return Edge(identity, source, target, label,
                    EdgeParams(direction="undirected", arrowhead="none", routing="straight",
                               label_offset_x=x, label_offset_y=y),
                    EdgeStyleParams(color=color, width=width, dash="dashed" if dashed else "solid",
                                    font_size=13, label_color=INK),
                    metadata={"lengthM": length} if length is not None else {})

    styles = {"A": CRANK_COLOR, "B": ROCKER_COLOR, "C": PROBE_COLOR, "O2": INK, "O4": INK}
    nodes = [
        note("assembly", "OPEN ASSEMBLY  /  POSITION ANALYSIS", 42, 13, 416, 30, text=SECONDARY, size=13),
        *[joint(identity, point, styles[identity]) for identity, point in START_POSE.items()],
        note("drive-heading", "KINEMATIC READOUT", 651, 43, 239, 44, fill=INK, text="#FFFFFF", size=16),
    ]
    for row, (identity, label, value, color) in enumerate((
            ("input", "Crank angle", "135.0°", CRANK_COLOR),
            ("output", "Rocker angle", "106.86°", ROCKER_COLOR),
            ("probe-x", "Point C · x", "0.0328 m", PROBE_COLOR),
            ("probe-y", "Point C · y", "0.5015 m", PROBE_COLOR))):
        top = 97 + 65*row
        nodes.extend((
            note(f"{identity}-label", label, 651, top, 111, 56, fill="#E8EFF6", text=SECONDARY, size=14),
            note(f"{identity}-value", value, 762, top, 128, 56, fill="#FFFFFF", text=color, size=21),
        ))
    nodes.extend((
        note("caption", "C is 0.4 m from A at +30° to the coupler.", 46, 479, 418, 34, text=SECONDARY),
        note("provenance", "University of Almería · Example 2.1", 647, 378, 247, 30, text=SECONDARY, size=13),
    ))
    diagram = Diagram(
        nodes, [
            link("frame", "O2", "O4", "Frame · 0.5 m", "#687E94", 4, GROUND, y=22),
            link("crank", "O2", "A", "Crank", CRANK_COLOR, 7, CRANK, x=-26, y=15),
            link("coupler", "A", "B", "Coupler", COUPLER_COLOR, 7, COUPLER, y=16),
            link("rocker", "O4", "B", "Rocker", ROCKER_COLOR, 7, ROCKER, y=-14),
            link("probe", "A", "C", "", PROBE_COLOR, 3, PROBE, dashed=True),
        ],
        id="four-bar-motion", title="Four-bar linkage",
        ThemeParams=ThemeParams(mode="scientific", background="#F4F7FA", foreground=INK,
                                accent=COUPLER_COLOR),
        EditorParams=EditorParams(grid_visible=False, minimap=False, inspector=False, palette=False, height=605),
        metadata={"reference": REFERENCE, "assembly": "open", "geometryUnits": "m",
                  "sampleOrigin": "Illustrative crank-angle setpoints with published initial pose"},
    )
    return WithMotion(diagram, MotionTimeline(
        4., tracks=tracks, signals=(drive,), fps=60, loop=True,
        parameters=(MotionVariable("zero-offset", 0., -30., 30., "Encoder zero correction", "°"),),
        events=(MotionEvent("published-pose", 0., "Published 135° pose"),),
    ))


def export_example(output):
    output.mkdir(parents=True, exist_ok=True)
    document = linkage_motion()
    Save(document, output / "four-bar-motion.diagram.json")
    Export(document, output / "four-bar-motion.html", format="html", mode="reader")
    (output / "four-bar-motion.R").write_text(Code(document, language="r"), encoding="utf-8")
    return document


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    export_example(parser.parse_args().output)
