"""Build editable single-cylinder and LS1 V8 motion studies with the public API."""

import argparse
from math import atan2, cos, degrees, hypot, pi, sin, sqrt
from pathlib import Path

from diagramengine import (
    CamLift, Code, Diagram, EditorParams, Export, MotionClock, MotionExpression, MotionTimeline, MotionTrack,
    MotionVariable, Node, NodeParams, NodeStyleParams, Save, SliderCrank, ThemeParams, WithMotion,
)


PAPER = "#0a1625"
PANEL = "#101f31"
LINE = "#2c4157"
TITLE = "#edf5ff"
MUTED = "#a2bbd1"
BLUE = "#69ccff"
GREEN = "#68d6c3"
AMBER = "#ffba68"
VIOLET = "#bc9ff5"
STEEL = "#728ba4"
FIRING_ORDER = (1, 8, 7, 2, 6, 5, 4, 3)
FIRE_ANGLE = {cylinder: 90 * index for index, cylinder in enumerate(FIRING_ORDER)}
PHASES = ("Intake", "Compression", "Power", "Exhaust")
PHASE_COLORS = (BLUE, VIOLET, AMBER, GREEN)
PHASE_BACKGROUNDS = ("#1b455e", "#382956", "#654027", "#224a4b")
STROKE_MM = 92.0
THROW_MM = STROKE_MM / 2
ROD_MM = 6.098 * 25.4
BORE_MM = 99.0
COMPRESSION_RATIO = 10.1
DURATION = 8
SPEED = 15


def expr(operation, *operands):
    return MotionExpression(operation, *operands)


def phase_at(crank, advance):
    return expr("mod", expr("add", crank, advance) if advance else crank, 720)


def phase_value(phase, values):
    result = values[-1]
    for index in range(2, -1, -1):
        result = expr("if", expr("lt", phase, 180 * (index + 1)), values[index], result)
    return result


def closed_path(points):
    return "M " + " L ".join(f"{x:.10g} {y:.10g}" for x, y in points) + " Z"


def rotate_points(points, theta):
    c, s = cos(theta), sin(theta)
    return [(x * c - y * s, x * s + y * c) for x, y in points]


def rod_outline(center_distance, scale, angle):
    # A symmetric envelope keeps the centre of rotation exactly midway
    # between the two pins, including an initially oblique rod.
    points = rotate_points([
        (-.5 * center_distance, -5 * scale), (-.45 * center_distance, -7 * scale),
        (.43 * center_distance, -6 * scale), (.5 * center_distance, -4 * scale),
        (.5 * center_distance, 5 * scale), (.43 * center_distance, 7 * scale),
        (-.45 * center_distance, 6 * scale), (-.5 * center_distance, 4 * scale),
    ], angle)
    half_width = max(18, *(abs(x) for x, _ in points))
    half_height = max(15, *(abs(y) for _, y in points))
    return half_width, half_height, closed_path(
        ((x + half_width) / (2 * half_width), (y + half_height) / (2 * half_height)) for x, y in points)


def circle_rod(center_x, center_y, throw, rod, theta):
    """Draw in the screen plane, with zero degrees at top dead centre."""
    crank_x = expr("add", center_x, SliderCrank(theta, throw, rod, "pin_lateral"))
    crank_y = expr("sub", center_y, SliderCrank(theta, throw, rod, "pin_axial"))
    piston_y = expr("sub", center_y, SliderCrank(theta, throw, rod, "piston_axial"))
    rod_drop = SliderCrank(theta, throw, rod, "rod_axial")
    angle = expr("mul", 180 / pi, SliderCrank(theta, throw, rod, "rod_angle"))
    return crank_x, crank_y, piston_y, rod_drop, angle


def small_outline(shape, path, width, height, dx, dy, padded_width, padded_height):
    if shape == "ellipse":
        path = ("M .5 0 C .776142 0 1 .223858 1 .5 C 1 .776142 .776142 1 .5 1 "
                "C .223858 1 0 .776142 0 .5 C 0 .223858 .223858 0 .5 0 Z")
    elif shape == "roundrect":
        path = "M .12 0 L .88 0 L 1 .12 L 1 .88 L .88 1 L .12 1 L 0 .88 L 0 .12 Z"
    elif shape == "rectangle":
        path = "M 0 0 L 1 0 L 1 1 L 0 1 Z"
    number = 0
    parts = []
    for token in path.split():
        if token.isalpha():
            parts.append(token)
        else:
            length, shift, frame = (width, dx, padded_width) if number % 2 == 0 else (height, dy, padded_height)
            parts.append(f"{(float(token) * length + shift) / frame:.10f}")
            number += 1
    return " ".join(parts)


def draw(nodes, identity, x, y, width, height, *, fill=PANEL, border=LINE,
         label="", font=16, color=TITLE, weight=600, shape="roundrect", path="",
         z=0, radius=10, border_width=1, end=None, opacity=1, parent=None,
         middle=None, fill_angle=0, vertices=(), alpha=1):
    # Small editable details occupy part of the native minimum-size path box.
    # Text labels keep their centres when a short text box needs padding.
    if width < 36 or height < 30:
        padded_width, padded_height = max(width, 36), max(height, 30)
        dx = (padded_width - width) / 2 if label else 0
        dy = (padded_height - height) / 2 if label else 0
        path = small_outline(shape, path, width, height, dx, dy, padded_width, padded_height)
        x, y, width, height, shape = x - dx, y - dy, padded_width, padded_height, "path"
    nodes.append(Node(
        identity, label, NodeParams=NodeParams(x=x, y=y, width=width, height=height,
                                              shape=shape, path=path, z_index=z, parent=parent, vertices=vertices),
        NodeStyleParams=NodeStyleParams(fill=fill, fill_end=end, fill_middle=middle, fill_angle=fill_angle,
                                        border_color=border, border_width=border_width,
                                        color=color, font_family="Arial", font_size=font,
                                        font_weight=weight, shadow=False, radius=radius,
                                        fill_opacity=opacity, opacity=alpha),
    ))


def label(nodes, identity, text, x, y, width, height, *, font=15, color=MUTED, weight=600):
    draw(nodes, identity, x, y, width, height, label=text, font=font, color=color,
         weight=weight, border_width=0, opacity=0, shape="rectangle", z=30)


def readout(tracks, identity, value, *, suffix="", decimals=0):
    tracks.append(MotionTrack("node", identity, "value", expression=value, suffix=suffix, decimals=decimals))


def animate(tracks, identity, **channels):
    tracks.extend(MotionTrack("node", identity, prop, expression=expression)
                  for prop, expression in channels.items())


def chassis(nodes, identity, width, height, eyebrow, headline, subtitle):
    draw(nodes, identity + ".frame", 0, 0, width, height, fill=PAPER, border_width=0, radius=20, z=-20)
    label(nodes, identity + ".eyebrow", eyebrow, 24, 18, width - 48, 26, font=13, color=BLUE, weight=700)
    label(nodes, identity + ".headline", headline, 24, 45, width - 48, 60, font=44, color=TITLE, weight=700)
    label(nodes, identity + ".subtitle", subtitle, 24, 107, width - 48, 27, font=16)


def crank_degrees():
    return expr("mul", 6 * SPEED, expr("time"))


def valve_lift(phase, start, maximum):
    return CamLift(expr("mul", pi / 180, phase), expr("mul", pi / 180, start),
                   pi, maximum, period=4*pi)


def cylinder(nodes, tracks, name, cx, cy, scale, phase, initial_phase, *, detailed=False,
             specification=(BORE_MM, STROKE_MM, ROD_MM, COMPRESSION_RATIO)):
    bore_mm, stroke_mm, rod_mm, compression = specification
    throw, rod = stroke_mm / 2 * scale, rod_mm * scale
    bore = bore_mm * scale
    mid = cy - rod - throw
    initial_theta = initial_phase * pi / 180
    initial_across = throw * sin(initial_theta)
    initial_crank_y = cy - throw * cos(initial_theta)
    initial_drop = sqrt(rod * rod - initial_across * initial_across)
    initial_piston_y = initial_crank_y - initial_drop
    initial_rod_angle = atan2(initial_drop, initial_across)
    rod_half_width, rod_half_height, rod_path = rod_outline(rod, scale, initial_rod_angle)
    theta = expr("mul", pi / 180, phase)
    crank_x, crank_y, piston_y, rod_drop, rod_angle = circle_rod(cx, cy, throw, rod, theta)
    piston_height = 35 * scale
    pin_radius = 6 * scale
    turn = name + "."

    def body(part, x, y, w, h, **style):
        draw(nodes, turn + part, x, y, w, h, **style)

    left, right = cx - bore / 2, cx + bore / 2
    crown_top = mid - piston_height * .66
    wall_bottom = mid + 2 * throw + piston_height
    well = stroke_mm / (compression - 1) * scale
    body("chamber", left, crown_top - well, bore, wall_bottom - crown_top + well,
         fill=PAPER, border=LINE, shape="rectangle", z=2)
    body("gas", left + 2, crown_top - well, bore - 4, well - 3,
         fill=PHASE_BACKGROUNDS[int(initial_phase // 180) % 4], border_width=0, shape="rectangle", z=4)
    animate(tracks, turn + "gas", fill=phase_value(phase, PHASE_BACKGROUNDS))
    for side, x in [("left", left - 5 * scale), ("right", right)]:
        body("wall." + side, x, crown_top - well, 5 * scale, wall_bottom - crown_top + well,
             fill=STEEL, end=LINE, border=STEEL, border_width=.7, shape="rectangle", z=9)
    body("head", left - 11 * scale, crown_top - well - 9 * scale, bore + 22 * scale, 8 * scale,
         fill=STEEL, end=LINE, border=STEEL, border_width=.6, radius=3, z=9)
    wheel = throw * 1.35
    body("flywheel", cx - wheel, cy - wheel, 2 * wheel, 2 * wheel,
         fill="#172a40", border=STEEL, border_width=1.7 if detailed else 1, shape="ellipse", z=3)
    tick = rotate_points([(-.011, -.465), (.011, -.465), (.011, -.35), (-.011, -.35)], initial_theta)
    body("index", cx - wheel, cy - wheel, 2 * wheel, 2 * wheel,
         fill=BLUE, border_width=0, shape="path", path=closed_path((x + .5, y + .5) for x, y in tick), z=4)
    animate(tracks, turn + "index", rotation=expr("sub", phase, initial_phase))
    body("shaft", cx - pin_radius, cy - pin_radius, 2 * pin_radius, 2 * pin_radius,
         fill=STEEL, border="#bfd1e1", border_width=.8, shape="ellipse", z=12)
    body("rod", cx + initial_across / 2 - rod_half_width,
         (initial_crank_y + initial_piston_y) / 2 - rod_half_height, 2 * rod_half_width, 2 * rod_half_height,
         fill=STEEL, end="#abbfd1", border="#adc3d7", shape="path", z=8, border_width=.7, path=rod_path)
    animate(tracks, turn + "rod",
            x=expr("sub", expr("mul", .5, expr("add", cx, crank_x)), rod_half_width),
            y=expr("sub", expr("sub", crank_y, expr("mul", .5, rod_drop)), rod_half_height),
            rotation=expr("sub", rod_angle, degrees(initial_rod_angle)))
    body("piston", left + 2, initial_piston_y - piston_height * .66, bore - 4, piston_height,
         fill="#bfd2e2", end="#7998b7", border="#d5e5f1", shape="path", z=10,
         path="M .04 0 L .96 0 C .985 0 1 .04 1 .13 L 1 .76 L .89 .96 L .66 .96 L .60 .71 L .40 .71 L .34 .96 L .11 .96 L 0 .76 L 0 .13 C 0 .04 .015 0 .04 0 Z")
    animate(tracks, turn + "piston", y=expr("sub", piston_y, piston_height * .66))
    body("crankpin", cx + initial_across - pin_radius, initial_crank_y - pin_radius, 2 * pin_radius, 2 * pin_radius,
         fill=AMBER, border=TITLE, border_width=.7 if detailed else .5, shape="ellipse", z=13)
    animate(tracks, turn + "crankpin", x=expr("sub", crank_x, pin_radius), y=expr("sub", crank_y, pin_radius))
    if detailed:
        for index in range(2):
            ring = (7 + index * 4) * scale
            body(f"ring.{index}", left + 3, initial_piston_y - piston_height * .66 + ring, bore - 6, 1.8 * scale,
                 fill=PAPER, border_width=0, shape="rectangle", z=11)
            animate(tracks, turn + f"ring.{index}", y=expr("add", piston_y, ring - piston_height * .66))
        body("wristpin", cx - pin_radius, initial_piston_y - pin_radius, 2 * pin_radius, 2 * pin_radius,
             fill=LINE, border=TITLE, border_width=.8, shape="ellipse", z=13)
        animate(tracks, turn + "wristpin", y=expr("sub", piston_y, pin_radius))
        for name, offset, start, tint in [("intake", -24, 0, BLUE), ("exhaust", 24, 540, GREEN)]:
            x, y = cx + offset * scale - 8 * scale, crown_top - 33 * scale
            body(name, x, y, 16 * scale, 30 * scale, fill=tint, border_width=0, shape="path", z=15,
                 path="M .45 0 L .55 0 L .55 .84 L .98 .94 L .98 1 L .02 1 L .02 .94 L .45 .84 Z")
            timing = expr("add", start, expr("parameter", "cam-offset"))
            animate(tracks, turn + name, y=expr("add", y, valve_lift(phase, timing, 9 * scale)))
    return piston_y, mid


def timeline(nodes, tracks, identity, title,
             specification=(BORE_MM, STROKE_MM, ROD_MM, COMPRESSION_RATIO), detailed=False):
    bore, stroke, rod, compression = specification
    parameters = [MotionVariable("rpm", SPEED, 5, 6500, "Engine speed", "rpm")]
    if detailed:
        parameters.append(MotionVariable("cam-offset", 0, -30, 30, "Valve timing offset", "crank degrees"))
    return WithMotion(
        Diagram(nodes, id=identity, title=title,
                ThemeParams=ThemeParams(mode="ink", background=PAPER, foreground=TITLE, accent=BLUE,
                                        grid_color=PAPER, muted=MUTED, font_family="Arial"),
                EditorParams=EditorParams(inspector=False, height=800),
                metadata={"mechanics": "rigid planar slider-crank", "bore_mm": bore, "stroke_mm": stroke,
                          "rod_center_distance_mm": rod, "compression_ratio": compression}),
        MotionTimeline(DURATION, tracks, parameters=parameters, fps=60, loop=True,
                       clock=MotionClock("rpm", reference=SPEED)),
    )


def single_cylinder(bore_mm=BORE_MM, stroke_mm=STROKE_MM, rod_mm=ROD_MM,
                    compression_ratio=COMPRESSION_RATIO):
    if not (70 <= bore_mm <= 115 and 55 <= stroke_mm <= 105 and 115 <= rod_mm <= 170
            and 7 <= compression_ratio <= 14):
        raise ValueError("Cylinder dimensions are outside the sectional study's supported drawing range")
    specification = (bore_mm, stroke_mm, rod_mm, compression_ratio)
    nodes, tracks = [], []
    chassis(nodes, "single", 1210, 744, "MECHANICAL STUDIES / 01", "Anatomy of a four-stroke cycle",
            "One cylinder  ·  720° of crank rotation  ·  Sectional schematic")
    draw(nodes, "section", 30, 158, 699, 451)
    draw(nodes, "instrument", 745, 158, 435, 451)
    draw(nodes, "cutaway.housing", 294, 211, 170, 224, fill="#1b2c40", end="#243851",
         border=LINE, shape="path", z=1,
         path="M 0 .03 L .11 0 L .89 0 L 1 .03 L .95 .13 L .95 .82 L .84 .82 L .82 1 L .18 1 L .16 .82 L .05 .82 L .05 .13 Z")
    draw(nodes, "cutaway.chamber-head", 318, 193, 122, 27, fill="#253c54", border=STEEL,
         radius=5, border_width=.8, z=1)
    draw(nodes, "cutaway.bedplate", 300, 540, 158, 18, fill="#263a50", radius=5,
         border=STEEL, border_width=.7, z=1)
    for i, y in enumerate((239, 272, 310, 349, 387)):
        for side, x in (("a", 303), ("b", 438)):
            draw(nodes, f"cutaway.fin.{side}.{i}", x, y, 17, 3, fill=STEEL,
                 border_width=0, opacity=.49, z=3)
    phase = phase_at(crank_degrees(), 0)
    scale = 1.16
    piston_y, tdc = cylinder(nodes, tracks, "mono", 379, 507, scale, phase, 0,
                            detailed=True, specification=specification)
    left = [
        ("intake", "Intake valve", 203, BLUE),
        ("crown", "Piston crown", 264, TITLE),
        ("wall", "Cylinder wall", 329, TITLE),
        ("shaft", "Crankshaft", 491, AMBER),
    ]
    for ident, text, y, tint in left:
        label(nodes, "callout." + ident, text, 56, y, 167, 25, color=tint, font=15)
        draw(nodes, "callout.line." + ident, 216, y + 12, 66, 2, fill=tint, border_width=0, opacity=.55)
    for ident, text, y, tint in [("exhaust", "Exhaust valve", 204, GREEN),
                                 ("rod", "Connecting rod", 419, TITLE),
                                 ("pin", "Crankpin", 474, AMBER)]:
        label(nodes, "callout." + ident, text, 507, y, 193, 25, color=tint, font=15)
        draw(nodes, "callout.line." + ident, 472, y + 12, 36, 2, fill=tint, border_width=0, opacity=.55)
    label(nodes, "live.heading", "LIVE INSTRUMENTATION", 768, 187, 389, 28, color=BLUE, font=14)
    draw(nodes, "live.stroke", 793, 225, 339, 57, label="Intake", font=26, fill="#233c56", border_width=0, z=5)
    animate(tracks, "live.stroke", label=phase_value(phase, PHASES), fill=phase_value(phase, PHASE_BACKGROUNDS))
    for ident, title, y, initial in [("angle", "Crank angle", 303, "0.0°"),
                                     ("travel", "Piston travel from TDC", 356, "0.0 mm"),
                                     ("rpm", "Engine speed", 409, "15 rpm")]:
        label(nodes, "live." + ident + ".label", title, 788, y, 208, 38, color=MUTED)
        draw(nodes, "live." + ident, 1000, y, 135, 38, label=initial, font=20, fill=PAPER, radius=8)
    readout(tracks, "live.angle", phase, suffix="°", decimals=1)
    readout(tracks, "live.travel", expr("div", expr("sub", piston_y, tdc), scale), suffix=" mm", decimals=1)
    readout(tracks, "live.rpm", expr("parameter", "rpm"), suffix=" rpm")
    for ident, title, x, start, tint in [("intake", "Intake lift", 773, 0, BLUE),
                                        ("exhaust", "Exhaust lift", 960, 540, GREEN)]:
        label(nodes, "live." + ident + ".label", title, x, 453, 175, 23, color=tint, font=13)
        draw(nodes, "live." + ident, x + 24, 481, 128, 36, label="0.0 mm", font=18, fill=PAPER, radius=8)
        timing = expr("add", start, expr("parameter", "cam-offset"))
        readout(tracks, "live." + ident, valve_lift(phase, timing, 9), suffix=" mm", decimals=1)
    label(nodes, "live.dimensions", f"{bore_mm:g} mm bore  /  {stroke_mm:g} mm stroke", 759, 525, 404, 25)
    label(nodes, "live.scope", f"{rod_mm:.2f} mm rod centres  /  {compression_ratio:g}:1 compression",
          751, 556, 422, 25, font=13)

    for index, (text, tint) in enumerate(zip(PHASES, PHASE_COLORS)):
        x = 30 + 289 * index
        draw(nodes, f"stroke.{index}", x, 634, 282, 65, fill=PANEL, border=tint, radius=8, border_width=.8)
        label(nodes, f"stroke.{index}.title", text, x + 12, 643, 258, 24, color=tint, font=17)
        label(nodes, f"stroke.{index}.range", f"{180*index}°–{180*(index+1)}°", x + 12, 670, 258, 16, font=13)
    draw(nodes, "stroke.cursor", 30, 706, 10, 12, shape="ellipse", fill=TITLE, border_width=0, z=9)
    animate(tracks, "stroke.cursor", x=expr("add", 30, expr("mul", 1140/720, phase)))
    return timeline(nodes, tracks, "single-cylinder", "Anatomy of a four-stroke cycle",
                    specification, detailed=True)


SECTION_CENTERS = ((232, 560), (625, 528), (1018, 496), (1411, 464))
SECTION_SCALE = .92
SECTION_BOX = (1640, 920)
PISTON_CROWN = -22.0
VALVE_LIFT_MM = 9
COLD = "#66d8ed"
HOT = "#ffb575"
METAL = "#617b8e"
RIM = "#aec5d2"
WORKING = "#9ee7f1"


def translated(center, angle, point):
    x, y = rotate_points([point], angle)[0]
    return center[0] + x, center[1] + y


def projected_part(nodes, identity, center, angle, size, path, **style):
    width, height = size
    # Reserve a square around the true mechanical pivot. The painted path
    # occupies only its actual dimensions and can rotate about that pivot.
    half = max(18, hypot(width, height) / 2)
    coordinates = []
    tokens = iter(path.split())
    for token in tokens:
        if token in ("M", "L", "C", "Z"):
            coordinates.append(token)
        else:
            unit_x, unit_y = float(token), float(next(tokens))
            x, y = rotate_points([((unit_x - .5) * width, (unit_y - .5) * height)], angle)[0]
            coordinates.extend(f"{min(1, max(0, .5 + value / (2 * half))):.13g}" for value in (x, y))
    draw(nodes, identity, center[0] - half, center[1] - half, 2 * half, 2 * half,
         shape="path", path=" ".join(coordinates), **style)
    return half


def plate(nodes, identity, points, **style):
    x, y = (min(point[axis] for point in points) for axis in (0, 1))
    w = max(point[0] for point in points) - x
    h = max(point[1] for point in points) - y
    draw(nodes, identity, x, y, w, h, shape="path",
         path=closed_path(((px - x) / w, (py - y) / h) for px, py in points), **style)


def beam(nodes, identity, start, end_point, thickness, **style):
    x, y = end_point[0] - start[0], end_point[1] - start[1]
    length = hypot(x, y)
    dx, dy = -y * thickness / (2 * length), x * thickness / (2 * length)
    plate(nodes, identity, [(start[0] + dx, start[1] + dy), (end_point[0] + dx, end_point[1] + dy),
                            (end_point[0] - dx, end_point[1] - dy), (start[0] - dx, start[1] - dy)], **style)


BOX_PATH = "M 0 0 L 1 0 L 1 1 L 0 1 Z"
PISTON_PATH = ("M .05 0 L .95 0 C .98 0 1 .03 1 .08 L 1 .58 L .93 .91 "
               "L .74 1 L .65 .83 L .62 .64 L .38 .64 L .35 .83 L .26 1 "
               "L .07 .91 L 0 .58 L 0 .08 C 0 .03 .02 0 .05 0 Z")
ROD_PATH = ("M .5 0 C .72 0 .78 .05 .76 .11 L .67 .20 L .71 .74 "
            "C .77 .81 1 .85 1 .90 C 1 .97 .81 1 .5 1 C .19 1 0 .97 0 .90 "
            "C 0 .85 .23 .81 .29 .74 L .33 .20 L .24 .11 C .22 .05 .28 0 .5 0 Z")
VALVE_PATH = "M .45 0 L .55 0 L .55 .78 L .95 .9 L 1 1 L 0 1 L .05 .9 L .45 .78 Z"
HOUSING_PATH = ("M .03 .03 L .18 0 L .86 0 L .98 .08 L 1 .2 L .96 .86 L "
                ".86 1 L .14 1 L .05 .92 L 0 .56 Z")
RUNNER_PATH = ("M .03 .07 C .18 0 .36 .04 .51 .19 C .69 .36 .66 .7 .82 .77 "
               "L 1 .79 L 1 1 L .76 .96 C .5 .87 .51 .54 .41 .39 "
               "C .3 .29 .18 .27 .02 .3 Z")
RUNNER_MIRROR = ("M .97 .07 C .82 0 .64 .04 .49 .19 C .31 .36 .34 .7 .18 .77 "
                 "L 0 .79 L 0 1 L .24 .96 C .5 .87 .49 .54 .59 .39 "
                 "C .7 .29 .82 .27 .98 .3 Z")
CRANK_WEB = ("M .19 .22 C .29 .035 .71 .035 .81 .22 L .66 .44 "
             "L .62 .82 C .62 .95 .38 .95 .38 .82 L .34 .44 Z")
CRANK_HIGHLIGHT = "M .32 .13 C .45 .07 .57 .07 .68 .13 L .64 .174 C .53 .13 .47 .13 .36 .174 Z"
ARROW = "M .36 0 L .64 0 L .64 .6 L 1 .6 L .5 1 L 0 .6 L .36 .6 Z"
ARROW_OUT = "M .5 0 L 1 .4 L .64 .4 L .64 1 L .36 1 L .36 .4 L 0 .4 Z"


def cutaway_rail(nodes, name, anchors, y, height, *, x_offset=0, fill=METAL, end=None, z=0):
    start = anchors[0][0] + x_offset, anchors[0][1] + y
    end_point = anchors[-1][0] + x_offset, anchors[-1][1] + y
    upstream = start[0] - 39, start[1] + 3.1
    downstream = end_point[0] + 43, end_point[1] - 3.4
    beam(nodes, name, upstream, downstream, height, fill=fill, end=end,
         fill_angle=90, border="#54758a", border_width=.7, z=z)


def build_bedplate(nodes, anchors, scale, throw, rod, pin_clearance):
    draw(nodes, "cutaway.field", 4, 160, 1632, 548, fill="#101c26", end="#0a131a",
         fill_angle=90, border="#243a48", radius=14, z=-20)
    label(nodes, "cutaway.view", "AXIALLY EXPLODED CUTAWAY  /  FRONT → REAR", 37, 182, 390, 26,
          font=15, color=WORKING)
    label(nodes, "cutaway.view.note", "Two connecting rods share each gold crankpin.", 36, 213, 400, 25,
          font=14, color="#98aebc")
    label(nodes, "ls1.intake.legend", "Cyan intake", 43, 248, 132, 22, color=COLD, font=14)
    label(nodes, "ls1.exhaust.legend", "Copper exhaust", 175, 248, 159, 22, color=HOT, font=14)
    label(nodes, "ls1.piston.legend", "Silver piston and wrist pin", 334, 248, 242, 22, color=RIM, font=14)
    joint_axes = (1516, 226)
    beam(nodes, "bank.axes.even", joint_axes, (1493, 203), 2.4, fill=HOT, border_width=0, z=-1)
    beam(nodes, "bank.axes.odd", joint_axes, (1539, 203), 2.4, fill=COLD, border_width=0, z=-1)
    label(nodes, "bank.axes.angle", "90°", 1492, 186, 48, 24, color=TITLE, font=15)
    label(nodes, "bank.axes.label", "BANK ANGLE", 1457, 228, 118, 23, color="#98aebc", font=12)
    for i, (x, y) in enumerate(anchors, 1):
        # Recesses and bolts on a cast saddle leave the moving web uncovered.
        draw(nodes, f"j{i}.bay", x - 66, y - 66, 132, 132, fill="#314651", end="#121f28",
             middle="#263d4a", fill_angle=116, shape="ellipse", border="#6d8796", border_width=1.6, z=1)
        draw(nodes, f"j{i}.recess", x - 56, y - 56, 112, 112, fill="#090f14", shape="ellipse",
             border="#526b7c", border_width=1.2, z=2)
        for step, (dx, dy) in enumerate(((-51, -38), (51, -38), (-51, 38), (51, 38))):
            draw(nodes, f"j{i}.cap-bolt.{step}", x + dx - 4, y + dy - 4, 8, 8,
                 fill="#8da5ad", end="#344855", shape="ellipse", border_width=0, opacity=.85, z=3)
        # A larger web has a constant native pivot at the saddle centre.
        ring = throw + 12 * scale
        draw(nodes, f"j{i}.inner-ring", x - ring, y - ring, 2 * ring, 2 * ring,
             shape="ellipse", fill="#14222b", end="#0c151d", border="#5d6a71", border_width=.6, z=2)
    cutaway_rail(nodes, "shaft.tunnel", anchors, 9, 109, fill="#182b37", end="#0c171f", z=-3)
    cutaway_rail(nodes, "shaft.back-flange", anchors, -35, 11, fill="#536b7d", end="#233d4b", z=-2)
    cutaway_rail(nodes, "shaft.longitudinal", anchors, 0, 36, fill="#354b59", end="#18242d", z=-1)
    cutaway_rail(nodes, "shaft.edge-light", anchors, -3, 6, fill="#7993a3", end="#172f3b", z=0)
    cutaway_rail(nodes, "shaft.sump", anchors, 59, 33, fill="#39515f", end="#0a131a", z=0)
    cutaway_rail(nodes, "shaft.sump-machined-edge", anchors, 49, 4, fill="#70899a", end="#283e4b", z=1)
    for side, angle in enumerate((-pi / 4, pi / 4)):
        head_axis = -rod - throw + PISTON_CROWN * scale - pin_clearance - 13 * scale
        # These slim braces run through the same local head location on
        # every cut plane. Within each section the foreground head conceals them.
        runner_anchors = [translated(center, angle, (0, head_axis)) for center in anchors]
        cutaway_rail(nodes, f"bank.{side}.deck", runner_anchors, 0, 23, fill="#37505f", end="#142731", z=-3)
        cutaway_rail(nodes, f"bank.{side}.rail", runner_anchors, -8, 5,
                     fill="#6d9baf" if side else "#557f94", end="#243845", z=-2)
    for i, (x, y) in enumerate(zip(anchors[:-1], anchors[1:]), 1):
        for step, f in enumerate((.22, .45, .68)):
            cx, cy = (start + (end - start) * f for start, end in zip(x, y))
            draw(nodes, f"shaft.fillet.{i}.{step}", cx - 6, cy - 23, 12, 46, shape="ellipse",
                 fill="#7093a7", end="#18252e", border_width=0, opacity=.38, z=0)


def cutaway_journal(nodes, tracks, number, center, phase, start, throw, scale):
    identity = f"j{number}"
    x, y = center
    angle = start * pi / 180 + pi / 4
    theta = expr("add", expr("mul", pi / 180, phase), pi / 4)
    end_x = expr("add", x, expr("mul", throw, expr("sin", theta)))
    end_y = expr("sub", y, expr("mul", throw, expr("cos", theta)))
    base_radius = 9.8 * scale
    size = (throw * 1.6, throw * 2.43)
    rotation = expr("sub", phase, start)
    for part, shape, fill, middle, end, level in (
        ("web", CRANK_WEB, "#3d5869", "#89a2ad", "#28414f", 5),
        ("machined-edge", CRANK_HIGHLIGHT, "#b4c4c9", None, "#455f6b", 6),
    ):
        projected_part(nodes, f"{identity}.{part}", center, angle + pi, size, shape,
                       fill=fill, middle=middle, end=end, fill_angle=102, border="#8299a5",
                       border_width=.6, z=level)
        animate(tracks, f"{identity}.{part}", rotation=rotation)
    draw(nodes, f"{identity}.main-bearing", x - base_radius - 2, y - base_radius - 2,
         2 * base_radius + 4, 2 * base_radius + 4, fill="#758b97", middle="#c6d2d2",
         end="#456170", fill_angle=108, border="#b2c5c8", border_width=1, shape="ellipse", z=12)
    px, py = x + throw * sin(angle), y - throw * cos(angle)
    for part, radius, fill, end, level in (
        ("pin", base_radius, "#dfab74", "#815733", 27),
        ("pin-inset", base_radius * .47, "#feead1", "#976940", 28),
    ):
        draw(nodes, f"{identity}.{part}", px - radius, py - radius, 2 * radius, 2 * radius,
             fill=fill, end=end, fill_angle=96, border="#ebbb87", border_width=.85, shape="ellipse", z=level)
        animate(tracks, f"{identity}.{part}", x=expr("sub", end_x, radius), y=expr("sub", end_y, radius))
    return (px, py), (end_x, end_y)


def cutaway_bank(nodes, tracks, number, center, angle, phase, start, rest_pin, crank_pin,
                 dimensions):
    bore, throw, rod, clearance, scale = dimensions
    prefix = f"c{number}"
    tint = COLD if number % 2 else HOT
    theta = expr("mul", pi / 180, phase)
    axial = expr("neg", SliderCrank(theta, throw, rod, "piston_axial"))
    rest_theta = start * pi / 180
    rest_bore = -throw * cos(rest_theta) - sqrt(rod ** 2 - (throw * sin(rest_theta)) ** 2)
    crown = PISTON_CROWN * scale
    head = -rod - throw + crown - clearance
    bearing_y = -rod + throw + 21 * scale
    wall = (head + bearing_y) / 2
    face_width = bore + 30 * scale
    bore_length = bearing_y - head

    def point(x, y):
        return translated(center, angle, (x, y))

    def along(x, y):
        mid_x, mid_y = point(x, 0)
        return (expr("add", mid_x, expr("mul", -sin(angle), y)),
                expr("add", mid_y, expr("mul", cos(angle), y)))

    def part(name, x, y, w, h, path=BOX_PATH, **style):
        return projected_part(nodes, f"{prefix}.{name}", point(x, y), angle, (w, h), path, **style)

    part("casting-shadow", 6 * scale, wall + 8 * scale, face_width, bore_length + 20 * scale, HOUSING_PATH,
         fill="#08131b", border_width=0, z=2)
    part("casting", 0, wall, face_width, bore_length + 20 * scale, HOUSING_PATH,
         fill="#3a5260", middle="#7c939b", end="#273d47", fill_angle=130,
         border="#849aa7", border_width=.8, z=3)
    part("bore", 0, wall, bore, bore_length,
         fill="#111b22", middle="#203039", end="#0f171d", fill_angle=112, border="#6d838b",
         border_width=.9, z=4)
    for i, x in enumerate((-(bore / 2 + 1 * scale), bore / 2 + 1 * scale)):
        part(f"liner.{i}", x, wall, 3.5 * scale, bore_length,
             fill="#5f7a83", end="#d1dbdc", fill_angle=20, border_width=0, z=6)
        for step in range(3):
            y = head + 16 * scale + 17 * scale * step
            part(f"casting-web.{i}.{step}", x + (3 * scale if i else -3 * scale), y,
                 11 * scale, 3 * scale, fill="#a3b1b3", end="#344a57", fill_angle=90,
                 opacity=.72, border_width=0, z=7)
    part("deck", 0, head - 7 * scale, face_width + 3 * scale, 12 * scale,
         fill="#6b858e", middle="#a0b4ba", end="#354d5b", fill_angle=106,
         border="#89a0ae", border_width=.7, z=9)
    part("head", 0, head - 25 * scale, face_width + 8 * scale, 27 * scale, HOUSING_PATH,
         fill="#435d69", middle="#78949d", end="#243b48", fill_angle=118,
         border="#8aa1ae", border_width=.7, z=10)
    part("cover", 0, head - 43 * scale, face_width + 5 * scale, 12 * scale, HOUSING_PATH,
         fill="#5c737d", end="#263845", fill_angle=102, border="#7d9aa9", border_width=1, z=11)

    # The colored cross-section is a four-point polygon from the head to
    # the exact moving crown. Its box remains constant across every pose.
    half = bore / 2 - 1.5 * scale
    bottom = -rod + throw + crown
    possible = [point(x, y) for x in (-half, half) for y in (head, bottom)]
    box_x, box_y = (min(p[i] for p in possible) for i in (0, 1))
    box_w = max(p[0] for p in possible) - box_x
    box_h = max(p[1] for p in possible) - box_y

    def normalized(x, y):
        return (x - box_x) / box_w, (y - box_y) / box_h

    def norm_length(value, origin, length):
        # Floating-point rounding near the outer bound must not make a vertex invalid.
        return expr("min", 1, expr("max", 0, expr("div", expr("sub", value, origin), length)))

    gas = [
        normalized(*point(-half, head)), normalized(*point(half, head)),
        normalized(*point(half, rest_bore + crown)), normalized(*point(-half, rest_bore + crown)),
    ]
    gas = [(min(1, max(0, u)), min(1, max(0, v))) for u, v in gas]
    right_x, right_y = along(half, expr("add", axial, crown))
    left_x, left_y = along(-half, expr("add", axial, crown))
    points = expr("points", *gas[0], *gas[1],
                  norm_length(right_x, box_x, box_w), norm_length(right_y, box_y, box_h),
                  norm_length(left_x, box_x, box_w), norm_length(left_y, box_y, box_h))
    rest_pulse = .39 * sin(pi * (start - 360) / 180) ** 2 if 360 <= start < 540 else 0
    draw(nodes, prefix + ".gas", box_x, box_y, box_w, box_h, vertices=gas, shape="polygon",
         fill=PHASE_COLORS[int(start // 180)], border_width=0, opacity=.52, alpha=.29 + rest_pulse, z=5)
    pulse = valve_lift(phase, 360, .39)
    animate(tracks, prefix + ".gas", vertices=points, fill=phase_value(phase, PHASE_COLORS),
            opacity=expr("add", .29, pulse))

    rest_wrist = point(0, rest_bore)
    wrist_x, wrist_y = along(0, axial)
    initial_rod_center = tuple((a + b) / 2 for a, b in zip(rest_wrist, rest_pin))
    initial_rotation = atan2(rest_pin[1] - rest_wrist[1], rest_pin[0] - rest_wrist[0])
    rod_half = projected_part(nodes, prefix + ".rod", initial_rod_center, initial_rotation - pi / 2,
                              (33 * scale, rod + 28 * scale), ROD_PATH,
                              fill="#bdd0d7" if number % 2 else "#d0ac84",
                              middle="#657982" if number % 2 else "#856a55",
                              end="#334e5d" if number % 2 else "#564133", fill_angle=115,
                              border="#b9c8c7" if number % 2 else "#cfb285", border_width=1.05, z=14)
    pin_x, pin_y = crank_pin
    animate(tracks, prefix + ".rod",
            x=expr("sub", expr("mul", .5, expr("add", pin_x, wrist_x)), rod_half),
            y=expr("sub", expr("mul", .5, expr("add", pin_y, wrist_y)), rod_half),
            rotation=expr("sub", expr("mul", 180 / pi,
                                      expr("atan2", expr("sub", pin_y, wrist_y), expr("sub", pin_x, wrist_x))),
                          degrees(initial_rotation)))
    # Children stay in the piston's native local coordinates and are editable.
    group = prefix + ".piston-assembly"
    box = (bore + 22 * scale) / 2
    draw(nodes, group, rest_wrist[0] - box, rest_wrist[1] - box, 2 * box, 2 * box,
         shape="group", border_width=0, opacity=0, z=17)
    animate(tracks, group, x=expr("sub", wrist_x, box), y=expr("sub", wrist_y, box))
    piston_height = 40 * scale
    for name, offset, w, h, path, color, middle, end, level in (
        ("piston", crown + piston_height / 2, bore - 4 * scale, piston_height, PISTON_PATH,
         "#edf1ee", "#9eb9c4", "#577487", 18),
        ("ring-1", crown + 5 * scale, bore - 6 * scale, 2.6 * scale, BOX_PATH,
         "#283942", None, "#466477", 19),
        ("ring-2", crown + 9.5 * scale, bore - 6 * scale, 2.4 * scale, BOX_PATH,
         "#253640", None, "#4b6672", 19),
    ):
        projected_part(nodes, f"{prefix}.{name}", translated((box, box), angle, (0, offset)),
                       angle, (w, h), path, fill=color, middle=middle, end=end, fill_angle=109,
                       border="#e1e4dc", border_width=.8 if level == 18 else 0, z=level, parent=group)
    r = 7.5 * scale
    draw(nodes, f"{prefix}.wristpin", box - r, box - r, 2 * r, 2 * r, shape="ellipse",
         fill="#1e3946", end="#9db6c1", fill_angle=98, border="#d9e8e5", border_width=1.2, z=22, parent=group)

    # Colored runner openings remain stationary; stems and heads translate
    # along their bore axis with the smooth illustrative valve cam.
    for name, direction, path, begin, color, arrow in (
        ("intake", -1, RUNNER_PATH, 0, COLD, ARROW),
        ("exhaust", 1, RUNNER_MIRROR, 540, HOT, ARROW_OUT),
    ):
        slot = direction * bore * .22
        timing = expr("add", begin, expr("parameter", "cam-offset"))
        lift = valve_lift(phase, timing, VALVE_LIFT_MM * scale)
        part(name + "-runner", slot + direction * 14 * scale, head - 26 * scale,
             34 * scale, 40 * scale, path, fill="#102630" if direction < 0 else "#271c15",
             end=color, fill_angle=107, border=color, border_width=.95, opacity=.81, z=11)
        spring = "M .24 0 L .82 .14 L .18 .28 L .82 .42 L .18 .56 L .82 .7 L .18 .84 L .76 1"
        part(name + "-spring", slot, head - 24 * scale, 6.5 * scale, 14 * scale, spring,
             fill="#10202b", opacity=0, border=RIM, border_width=.8, z=13)
        height = 29 * scale
        valve_offset = head - height / 2 + 1.5 * scale
        rest_lift = VALVE_LIFT_MM * scale * sin(pi * ((start - begin) % 720) / 180) ** 2 \
            if (start - begin) % 720 < 180 else 0
        size = part(name, slot, valve_offset + rest_lift, 12 * scale, height, VALVE_PATH,
                    fill=color, end="#e3e9de", fill_angle=110, border="#aebdbd", border_width=.5, z=25)
        vx, vy = along(slot, expr("add", valve_offset, lift))
        animate(tracks, prefix + "." + name, x=expr("sub", vx, size), y=expr("sub", vy, size))
        part(name + "-flow", slot + direction * 18 * scale, head - 22 * scale,
             9 * scale, 16 * scale, arrow,
             fill=color, border_width=0, alpha=.10 + .75 * rest_lift / (VALVE_LIFT_MM * scale), z=24)
        animate(tracks, prefix + "." + name + "-flow",
                opacity=expr("add", .10, expr("mul", .75 / (VALVE_LIFT_MM * scale), lift)))

    badge_x, badge_y = point(0, head - 67 * scale)
    draw(nodes, prefix + ".tag", badge_x - 27, badge_y - 15, 54, 30, label=f"C{number}",
         font=16, color=tint, fill="#182531", border="#365467", radius=7, z=26)


def ls1_v8(bore_mm=BORE_MM, stroke_mm=STROKE_MM, rod_mm=ROD_MM,
           compression_ratio=COMPRESSION_RATIO, rpm=800):
    if not (70 <= bore_mm <= 115 and 55 <= stroke_mm <= 105 and 115 <= rod_mm <= 170
            and 7 <= compression_ratio <= 14):
        raise ValueError("Cylinder dimensions are outside the sectional study's supported drawing range")
    if not 15 <= rpm <= 6500:
        raise ValueError("Engine speed must be between 15 and 6500 rpm")
    bore, throw, rod = (value * SECTION_SCALE for value in (bore_mm, stroke_mm / 2, rod_mm))
    clearance = stroke_mm * SECTION_SCALE / (compression_ratio - 1)
    dimensions = (bore, throw, rod, clearance, SECTION_SCALE)
    nodes, tracks = [], []
    width, height = SECTION_BOX
    draw(nodes, "ls1.backdrop", 0, 0, width, height, fill="#0c151d", end="#090f15",
         fill_angle=110, border_width=0, shape="rectangle", z=-30)
    label(nodes, "ls1.mark", "MECHANICAL STUDIES  /  02", 48, 28, 324, 24,
          font=14, color=WORKING, weight=700)
    label(nodes, "ls1.name", "LS1 V8  /  Cross-plane cutaway", 37, 56, 761, 59,
          font=47, color=TITLE, weight=700)
    label(nodes, "ls1.banks", "90° bank angle   ·   Four shared rod journals   ·   720° four-stroke cycle",
          46, 119, 692, 23, font=15, color="#a5bbc7")

    # Timelines retain a precise two-revolution reference window. The
    # browser's RPM clock decides how quickly it travels through that window.
    crank = crank_degrees()
    fire = phase_at(crank, 0)
    build_bedplate(nodes, SECTION_CENTERS, SECTION_SCALE, throw, rod, clearance)
    for journal, center in enumerate(SECTION_CENTERS, 1):
        odd = 2 * journal - 1
        start = (360 - FIRE_ANGLE[odd]) % 720
        rest_pin, running_pin = cutaway_journal(nodes, tracks, journal, center, phase_at(crank, start),
                                                start, throw, SECTION_SCALE)
        for number, angle in ((odd, pi / 4), (odd + 1, -pi / 4)):
            local_advance = (360 - FIRE_ANGLE[number]) % 720
            phase = phase_at(crank, local_advance)
            cutaway_bank(nodes, tracks, number, center, angle, phase, local_advance,
                         rest_pin, running_pin, dimensions)
        x, y = center
        label(nodes, f"j{journal}.number", f"JOURNAL {journal}   ·   C{odd} / C{odd + 1}",
              x - 91, y + 81, 182, 30, font=14, color=RIM)

    flywheel = (108, 569)
    x, y = flywheel
    for shift, radius, fill, end, level in (
        (9, 52, "#0a1721", "#344e5d", 5),
        (4, 56, "#6e8291", "#243646", 6),
        (0, 53, "#344c5a", "#122632", 8),
        (0, 38, "#182934", "#39505a", 9),
        (0, 12, "#698691", "#d6e1dd", 13),
    ):
        draw(nodes, f"flywheel.rim.{level}", x + shift - radius, y - radius, 2 * radius, 2 * radius,
             fill=fill, end=end, fill_angle=116, shape="ellipse",
             border="#7e959f", border_width=.9, z=level)
    teeth = []
    for index in range(16):
        angle = index * pi / 8
        teeth.append(closed_path((px + .5, py + .5) for px, py in rotate_points(
            [(-.010, -.49), (.010, -.49), (.013, -.45), (-.013, -.45)], angle)))
    draw(nodes, "flywheel.teeth", x - 53, y - 53, 106, 106, shape="path", path=" ".join(teeth),
         fill="#bdcbca", border_width=0, z=10)
    animate(tracks, "flywheel.teeth", rotation=crank)
    for index, fill in enumerate((COLD, "#697d84", "#2f4654")):
        angle = 2 * pi * index / 3
        spoke = closed_path((px + .5, py + .5) for px, py in rotate_points(
            [(-.038, -.33), (.038, -.33), (.045, -.14), (-.045, -.14)], angle))
        draw(nodes, f"flywheel.spoke.{index}", x - 53, y - 53, 106, 106, shape="path",
             path=spoke, fill=fill, border_width=0, z=11)
        animate(tracks, f"flywheel.spoke.{index}", rotation=crank)
    label(nodes, "flywheel.label", "FLYWHEEL", 47, 632, 108, 25, font=13)

    for identity, label_text, left, size, start, tint in (
        ("rpm", "ENGINE SPEED", 870, 231, f"{rpm:g} rpm", WORKING),
        ("angle", "CRANK ANGLE / 720°", 1115, 230, "0.0°", TITLE),
        ("firing", "LAST FIRING EVENT", 1359, 249, "Cylinder 1", HOT),
    ):
        draw(nodes, f"ls1.{identity}.plate", left, 32, size, 103, fill="#121f2a", end="#0e1a24",
             fill_angle=88, border="#355163", radius=13)
        label(nodes, f"ls1.{identity}.heading", label_text, left + 5, 44, size - 10, 21,
              color=MUTED, font=13, weight=700)
        label(nodes, f"ls1.{identity}", start, left + 5, 69, size - 10, 53, color=tint, font=34, weight=700)
    fire_slot = expr("floor", expr("div", fire, 90))
    current = "Cylinder 3"
    for index in range(6, -1, -1):
        current = expr("if", expr("lt", fire_slot, index + 1), f"Cylinder {FIRING_ORDER[index]}", current)
    animate(tracks, "ls1.firing", label=current)
    readout(tracks, "ls1.angle", fire, suffix="°", decimals=1)
    readout(tracks, "ls1.rpm", expr("parameter", "rpm"), suffix=" rpm")

    draw(nodes, "ls1.timing", 28, 722, 1584, 143, fill="#111e28", end="#0a141c",
         fill_angle=90, border="#263e4d", radius=12)
    label(nodes, "ls1.order.heading", "FIRING ORDER", 42, 728, 169, 26, color=WORKING, font=15)
    label(nodes, "ls1.order.note", "Gold marks the most recent firing event", 1234, 728, 347, 26,
          color="#98aebc", font=14)
    for index, number in enumerate(FIRING_ORDER):
        x = 44 + 194 * index
        draw(nodes, f"event.{number}", x, 766, 176, 79, fill="#2b241d" if number == 1 else "#13212c",
             border="#324857", border_width=1, radius=8)
        active = expr("lt", fire, 90 * (index + 1))
        if index:
            active = expr("if", expr("lt", fire, 90 * index), False, active)
        animate(tracks, f"event.{number}", fill=expr("if", active, "#2b241d", "#13212c"))
        label(nodes, f"event.{number}.angle", f"C{number}  ·  {90*index}°", x + 21, 772, 134, 34,
              color=TITLE, font=18, weight=700)
        draw(nodes, f"event.{number}.lamp", x + 145, 786, 9, 9, shape="ellipse",
             fill=AMBER if number == 1 else LINE, border_width=0, z=9)
        animate(tracks, f"event.{number}.lamp", fill=expr("if", active, AMBER, LINE))
        phase = phase_at(crank, (360 - FIRE_ANGLE[number]) % 720)
        initial_phase = (360 - FIRE_ANGLE[number]) % 720
        label(nodes, f"c{number}.stroke", PHASES[initial_phase // 180], x + 17, 804, 142, 28,
              font=16, color=RIM)
        animate(tracks, f"c{number}.stroke", label=phase_value(phase, PHASES))
    label(nodes, "ls1.dimensions",
          f"{bore_mm:g} mm bore  ·  {stroke_mm:g} mm stroke  ·  {rod_mm:.2f} mm rod centres  ·  {compression_ratio:g}:1 compression",
          28, 876, 796, 23, color="#8ba3b2", font=14)
    label(nodes, "ls1.note", "Section planes separated for inspection  ·  Idealized valve and gas visualization",
          825, 878, 771, 20, color="#8ba3b2", font=13)

    title = "LS1 V8 cross-plane cutaway"
    return WithMotion(
        Diagram(nodes, id="ls1-v8", title=title,
                ThemeParams=ThemeParams(mode="ink", background="#090f15", foreground=TITLE, accent=COLD,
                                        grid_color="#090f15", muted=MUTED, font_family="Arial"),
                EditorParams=EditorParams(inspector=False, height=800),
                metadata={"mechanics": "planar rigid slider-cranks on four shared cross-plane journals",
                          "bore_mm": bore_mm, "stroke_mm": stroke_mm, "rod_center_distance_mm": rod_mm,
                          "compression_ratio": compression_ratio, "bank_angle_degrees": 90}),
        MotionTimeline(DURATION, tracks, parameters=[
            MotionVariable("rpm", rpm, 15, 6500, "Engine speed", "rpm"),
            MotionVariable("cam-offset", 0, -30, 30, "Valve timing offset", "crank degrees"),
        ], fps=60, loop=True, rate=.025, clock=MotionClock("rpm", reference=SPEED)),
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    for build in (single_cylinder, ls1_v8):
        document = build()
        path = args.output / document["id"]
        Save(document, path.with_suffix(".diagram.json"))
        Export(document, path.with_suffix(".html"), mode="reader")
        for language, suffix in [("python", ".py"), ("r", ".R")]:
            path.with_suffix(suffix).write_text(Code(document, language=language), encoding="utf-8")
