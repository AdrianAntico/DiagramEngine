"""Build editable single-cylinder and LS1 V8 motion studies with the public API."""

import argparse
from math import atan2, cos, degrees, pi, sin, sqrt
from pathlib import Path

from diagramengine import (
    CamLift, Code, Diagram, EditorParams, Export, MotionExpression, MotionTimeline, MotionTrack,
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
         z=0, radius=10, border_width=1, end=None, opacity=1):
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
                                              shape=shape, path=path, z_index=z),
        NodeStyleParams=NodeStyleParams(fill=fill, fill_end=end, fill_angle=0,
                                        border_color=border, border_width=border_width,
                                        color=color, font_family="Arial", font_size=font,
                                        font_weight=weight, shadow=False, radius=radius,
                                        fill_opacity=opacity),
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
    return expr("mul", expr("mul", 6, expr("parameter", "rpm")), expr("time"))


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
    parameters = [MotionVariable("rpm", SPEED, 5, 60, "Engine speed", "rpm")]
    if detailed:
        parameters.append(MotionVariable("cam-offset", 0, -30, 30, "Valve timing offset", "crank degrees"))
    return WithMotion(
        Diagram(nodes, id=identity, title=title,
                ThemeParams=ThemeParams(mode="ink", background=PAPER, foreground=TITLE, accent=BLUE,
                                        grid_color=PAPER, muted=MUTED, font_family="Arial"),
                EditorParams=EditorParams(inspector=False, height=800),
                metadata={"mechanics": "rigid planar slider-crank", "bore_mm": bore, "stroke_mm": stroke,
                          "rod_center_distance_mm": rod, "compression_ratio": compression}),
        MotionTimeline(DURATION, tracks, parameters=parameters, fps=60, loop=True),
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


def ls1_v8():
    nodes, tracks = [], []
    chassis(nodes, "ls1", 1372, 758, "MECHANICAL STUDIES / 02", "How an LS1 V8 fires",
            "Cross-plane firing sequence  ·  Unrolled bank view  ·  One power event every 90°")
    crank = crank_degrees()
    fire = phase_at(crank, 0)
    cylinder_zones = ((179, 389, 599, 809), (1, 3, 5, 7), (2, 4, 6, 8))
    label(nodes, "bank.odd", "ODD BANK", 22, 252, 72, 24, color=BLUE, font=11)
    label(nodes, "bank.even", "EVEN BANK", 20, 491, 74, 24, color=GREEN, font=11)
    for bank, cylinders in enumerate(cylinder_zones[1:]):
        top = 152 + bank * 239
        for cx, number in zip(cylinder_zones[0], cylinders):
            start = FIRE_ANGLE[number]
            local_advance = 360 - start
            phase = phase_at(crank, local_advance)
            prefix = f"c{number}"
            initial = local_advance % 720
            draw(nodes, f"{prefix}.card", cx - 85, top, 193, 226, radius=12)
            draw(nodes, f"{prefix}.id", cx - 65, top + 15, 32, 32, label=str(number), font=17,
                 fill="#224563" if bank == 0 else "#225453", border_width=0, z=20)
            label(nodes, f"{prefix}.timing", f"Fires at {start}°", cx - 28, top + 13, 121, 38, font=14)
            cylinder(nodes, tracks, prefix, cx + 10, top + 170, .48, phase, initial)
            draw(nodes, f"{prefix}.stroke", cx - 57, top + 201, 136, 22,
                 label=PHASES[initial // 180], font=13,
                 fill=PHASE_BACKGROUNDS[initial // 180], border_width=0, z=15, radius=7)
            animate(tracks, f"{prefix}.stroke", label=phase_value(phase, PHASES),
                    fill=phase_value(phase, PHASE_BACKGROUNDS))
    draw(nodes, "ls1.timing", 947, 152, 395, 465)
    label(nodes, "ls1.firing.heading", "LIVE FIRING ORDER", 968, 175, 350, 24, color=BLUE)
    for index, number in enumerate(FIRING_ORDER):
        y = 220 + 36 * index
        draw(nodes, f"event.{number}", 989, y, 124, 30, label=f"Cylinder {number}", font=15,
             fill=PHASE_BACKGROUNDS[2] if number == 1 else PAPER, border_width=0, radius=7)
        active = expr("lt", fire, 90 * (index + 1))
        if index:
            active = expr("if", expr("lt", fire, 90 * index), False, active)
        animate(tracks, f"event.{number}", fill=expr("if", active, PHASE_BACKGROUNDS[2], PAPER))
        label(nodes, f"event.{number}.angle", f"{90*index:>3}°", 1130, y, 56, 30, color=TITLE)
        draw(nodes, f"event.{number}.lamp", 1230, y + 9, 12, 12, shape="ellipse",
             fill=AMBER if number == 1 else LINE, border_width=0, z=9)
        animate(tracks, f"event.{number}.lamp", fill=expr("if", active, AMBER, LINE))
    label(nodes, "ls1.angle.label", "Cycle angle", 986, 545, 115, 39)
    draw(nodes, "ls1.angle", 1101, 546, 89, 37, label="0.0°", font=20, fill=PAPER, radius=6)
    draw(nodes, "ls1.rpm", 1202, 546, 101, 37, label="15 rpm", font=19, fill=PAPER, radius=6)
    readout(tracks, "ls1.angle", fire, suffix="°", decimals=1)
    readout(tracks, "ls1.rpm", expr("parameter", "rpm"), suffix=" rpm")
    draw(nodes, "ls1.footer", 30, 645, 1312, 74, border=LINE)
    label(nodes, "ls1.journals", "SHARED ROD JOURNALS     1 / 2      3 / 4      5 / 6      7 / 8", 55, 655, 1262, 24,
          font=15, color=TITLE, weight=700)
    label(nodes, "ls1.note", "Unrolled sections show each piston along its own bore. Firing markers stay lit for the following 90° interval.",
          46, 686, 1280, 20, font=14)
    return timeline(nodes, tracks, "ls1-v8", "How an LS1 V8 fires")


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
