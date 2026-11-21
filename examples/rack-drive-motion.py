"""Native rack-and-pinion mechanism driven by prepared or live encoder values."""
import argparse
from math import cos, pi, sin, tau
from pathlib import Path

from diagramengine import (
    Code, Diagram, EditorParams, Export, MotionExpression, MotionTimeline, MotionTrack, Node,
    NodeParams, NodeStyleParams, SampleMotionSignal, Save, ThemeParams, WithMotion,
)

RADIUS = 72
TEETH = 20
PITCH = tau * RADIUS / TEETH
BACKGROUND = "#0c151e"
FRAME = "#192b39"
LIGHT = "#eef5f8"
MUTED = "#a6bac7"
CYAN = "#62d6e9"
AMBER = "#ffc277"


def rack_drive():
    """Link screen coordinates to the supplied encoder with x = -r times angle."""
    nodes, tracks = [], []

    def part(identity, x, y, width, height, *, label="", fill=FRAME, border="#304655",
             color=LIGHT, font=16, font_weight=400, shape="roundrect", path=None, parent=None, z=0):
        frame_w, frame_h = max(36, width), max(30, height)
        if frame_w != width or frame_h != height:
            rx, ry = width / frame_w / 2, height / frame_h / 2
            coords = (
                [(.5+rx*cos(i*tau/24), .5+ry*sin(i*tau/24)) for i in range(24)] if shape == "ellipse"
                else [(.5-rx, .5-ry), (.5+rx, .5-ry), (.5+rx, .5+ry), (.5-rx, .5+ry)]
            )
            x, y = x-(frame_w-width)/2, y-(frame_h-height)/2
            width, height, shape, path = frame_w, frame_h, "path", outline(coords)
        options = {} if path is None else {"path": path}
        nodes.append(Node(identity, label, NodeParams=NodeParams(
            x=x, y=y, width=width, height=height, shape=shape, parent=parent, z_index=z, **options),
            NodeStyleParams=NodeStyleParams(fill=FRAME if fill=="transparent" else fill, border_color=border,
                border_width=0 if border is None else 1, color=color, font_size=font,
                font_weight=font_weight, fill_opacity=0 if fill=="transparent" else 1, shadow=False)))

    def text(identity, label, x, y, width, height, *, size=16, color=MUTED, weight=400):
        part(identity, x, y, width, height, label=label, fill="transparent", border=None,
             color=color, font=size, font_weight=weight, z=6)

    def track(target, property, expression, *, suffix="", decimals=0):
        tracks.append(MotionTrack("node", target, property, expression=expression,
                                   suffix=suffix, decimals=decimals))

    def outline(points):
        return "M " + " L ".join(f"{x:.9g} {y:.9g}" for x, y in points) + " Z"

    part("page", 0, 0, 1000, 554, fill=BACKGROUND, border=None, z=-10)
    text("heading", "Rack and pinion drive", 32, 23, 478, 42, size=32, color=LIGHT, weight=700)
    text("intro", "Encoder angle commands a measured linear travel", 30, 78, 480, 26, size=16)
    part("cutaway", 32, 125, 936, 327, fill="#101e29", z=-5)
    part("base.outer", 70, 382, 858, 32, fill="#253d4c")
    part("base.slot", 85, 387, 828, 19, fill="#07121a")
    for index in range(17):
        part("rule." + str(index), 135+45*index, 419, 1, 12,
             fill="#476373", border=None, shape="rectangle")
    part("datum.center", 499, 153, 2, 276, fill="#517380", border=None, shape="rectangle", z=-2)

    box, cx, cy = 174, 500, 278
    gear_points = []
    for tooth in range(TEETH):
        for fraction, radius in ((-.5, 66), (-.31, 66), (-.19, 80),
                                 (.19, 80), (.31, 66), (.5, 66)):
            a = (tooth+fraction)*tau/TEETH
            gear_points.append((.5+radius*cos(a)/box, .5+radius*sin(a)/box))
    part("drive.rotor", cx-box/2, cy-box/2, box, box, fill="transparent", border=None, shape="group")
    part("drive.teeth", 0, 0, box, box, shape="path", path=outline(gear_points),
         fill="#4b7182", border="#a4c4cf", parent="drive.rotor", z=2)
    part("drive.face", 23, 23, 128, 128, shape="ellipse", fill="#284b5b",
         border="#9ab7c1", parent="drive.rotor", z=3)
    for index in range(4):
        a = index*pi/2
        x, y = box/2+40*cos(a)-12, box/2+40*sin(a)-12
        part("drive.aperture."+str(index), x, y, 24, 24, shape="ellipse",
             fill="#122432", border="#658895", parent="drive.rotor", z=4)
    part("drive.index", box/2+48, box/2-3, 14, 6, fill=AMBER,
         border=None, shape="rectangle", parent="drive.rotor", z=5)
    part("drive.hub", cx-20, cy-20, 40, 40, shape="ellipse", fill="#6c8790", border="#cedbe0", z=5)
    part("drive.axle", cx-8, cy-8, 16, 16, shape="ellipse", fill=BACKGROUND, border="#a5c3c9", z=6)

    teeth, rack_x = 23, cx - 12*PITCH
    teeth_points = [(0, 1), (0, .40)]
    for index in range(teeth):
        for fraction, height in ((0, .40), (.25, .40), (.37, 0), (.63, 0), (.75, .40), (1, .40)):
            teeth_points.append(((index+fraction)/teeth, height))
    teeth_points.append((1, 1))
    part("rack", rack_x, cy+RADIUS-6, teeth*PITCH, 46,
         fill="#638d9d", border="#c0d1d4", shape="path", path=outline(teeth_points), z=1)
    part("rack.gauge", cx-18, 405, 36, 9, fill=CYAN, border=None, z=3)

    angle = MotionExpression("signal", "encoder")
    mm = MotionExpression("mul", -RADIUS, angle)
    deg = MotionExpression("mul", 180/pi, angle)
    track("drive.rotor", "rotation", deg)
    track("rack", "x", MotionExpression("add", rack_x, mm))
    track("rack.gauge", "x", MotionExpression("add", cx-18, mm))

    for index, (identity, name, value, unit) in enumerate((
        ("angle", "PINION ENCODER", deg, "°"),
        ("travel", "RACK POSITION", mm, " mm"),
        ("torque", "SUPPLIED TORQUE", MotionExpression("signal", "torque"), " N·m"),
    )):
        x = 40+index*312
        part("panel."+identity, x, 472, 296, 63)
        text("heading."+identity, name, x+12, 475, 272, 20, size=12)
        text("readout."+identity, "0"+unit, x+12, 495, 272, 36, size=24,
             color=CYAN if index<2 else AMBER, weight=700)
        track("readout."+identity, "value", value, suffix=unit, decimals=1)

    times = [index/24 for index in range(145)]
    encoder = SampleMotionSignal("encoder", times, lambda t: .95*sin(tau*t/6))
    torque = SampleMotionSignal("torque", times, lambda t: 1.8+.65*cos(tau*t/6))
    document = Diagram(nodes, id="rack-drive", title="Rack and pinion drive",
                       ThemeParams=ThemeParams(mode="ink", background=BACKGROUND, foreground=LIGHT,
                                               accent=CYAN, grid_color=BACKGROUND),
                       EditorParams=EditorParams(inspector=False, height=624),
                       metadata={"radius_mm": RADIUS, "pitch_mm": PITCH, "teeth": TEETH,
                                 "simulation": "Prepared illustrative encoder and torque, ideal pitch relation"})
    return WithMotion(document, MotionTimeline(6, tracks, signals=[encoder, torque], fps=60, loop=True))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    output = parser.parse_args().output
    output.mkdir(parents=True, exist_ok=True)
    native = rack_drive()
    Save(native, output / "rack-drive.diagram.json")
    Export(native, output / "rack-drive.html", mode="reader")
    for language, extension in (("python", "py"), ("r", "R")):
        (output / ("rack-drive." + extension)).write_text(Code(native, language=language), encoding="utf-8")
