"""Play a sampled analytical mass-spring-damper solution as native motion."""

import argparse
from math import cos, exp, sin, sqrt
from pathlib import Path

from diagramengine import (
    Code, Diagram, Edge, EdgeParams, EdgeStyleParams, EditorParams, Export, MotionExpression,
    MotionTimeline, MotionTrack, Node, NodeParams, NodeStyleParams, Port, SampleMotionSignal,
    Save, ThemeParams, WithMotion,
)


REFERENCE = "https://openstax.org/books/university-physics-volume-1/pages/15-5-damped-oscillations"
MASS, STIFFNESS, DAMPING, RELEASE = 1., 16., 1.5, .12
DURATION, SAMPLE_RATE = 8, 24
PAPER, PANEL, GRID, INK = "#f5f8fb", "#ffffff", "#d4deea", "#102d45"
TEAL, BLUE, MUTED = "#077679", "#1760aa", "#4d6479"


def solution(time):
    """Return displacement and velocity for a spring released from rest."""
    decay = DAMPING / (2 * MASS)
    frequency = sqrt(STIFFNESS / MASS - decay * decay)
    envelope = RELEASE * exp(-decay * time)
    x = envelope * (cos(frequency * time) + decay / frequency * sin(frequency * time))
    v = -envelope * (STIFFNESS / MASS) / frequency * sin(frequency * time)
    return x, v


def build():
    nodes, tracks = [], []

    def box(identity, label, x, y, width, height, *, fill=PANEL, stroke=GRID, text=INK,
            font=16, weight=500, shape="roundrect", path="", ports=()):
        nodes.append(Node(
            identity, label, NodeParams=NodeParams(x=x, y=y, width=width, height=height,
                                                  shape=shape, path=path),
            NodeStyleParams=NodeStyleParams(fill=fill, border_color=stroke, border_width=1,
                                           color=text, font_size=font, font_weight=weight, shadow=False),
            ports=ports,
        ))

    def text(identity, label, x, y, width, height, **style):
        box(identity, label, x, y, width, height, fill=PAPER, stroke=PAPER, **style)

    def track(identity, prop, expression, **formatting):
        tracks.append(MotionTrack("node", identity, prop, expression=expression, **formatting))

    expr = MotionExpression
    box("page", "", 0, 0, 1080, 590, fill=PAPER, stroke=PAPER)
    text("name", "Damped harmonic motion", 44, 20, 992, 55, font=38, weight=720)
    text("subtitle", "Free response of a mass on a spring after release from rest", 44, 82, 992, 34,
         text=MUTED, font=17)
    box("mechanism-panel", "", 45, 139, 650, 174)
    box("values-panel", "", 715, 139, 318, 174)
    box("chart-panel", "", 45, 332, 988, 217)
    box("wall", "Anchor", 67, 197, 108, 51, fill=INK, stroke=INK, text=PANEL, weight=650,
        ports=[Port("spring", side="right", direction="output")])
    box("release-mass", "1 kg", 526, 197, 97, 51, fill=TEAL, stroke=TEAL, text=PANEL, font=20, weight=700,
        ports=[Port("spring", side="left", direction="input")])
    spring_center = [(0, .5), (.04, .5), *[(i / 13, .18 if i % 2 else .82) for i in range(1, 13)],
                     (.96, .5), (1, .5)]
    outline = [(x, y-.06) for x, y in spring_center] + [(x, y+.06) for x, y in reversed(spring_center)]
    spring = "M " + " L ".join(f"{x:.9f} {y:.9f}" for x, y in outline) + " Z"
    box("spring-coils", "", 175, 203.5, 351, 38, fill=BLUE, stroke=BLUE, shape="path", path=spring)
    box("physical-values", "k = 16 N/m  ·  c = 1.5 kg/s", 175, 260, 380, 36, stroke=PANEL, text=MUTED)
    box("x-value", "+120.00 mm", 732, 157, 138, 48, fill=TEAL, stroke=TEAL, text=PANEL, font=19, weight=700)
    box("v-value", "0.00 mm/s", 878, 157, 138, 48, fill=BLUE, stroke=BLUE, text=PANEL, font=19, weight=700)
    box("x-label", "Displacement", 732, 210, 138, 31, stroke=PANEL, text=MUTED, font=14)
    box("v-label", "Velocity", 878, 210, 138, 31, stroke=PANEL, text=MUTED, font=14)
    box("sample-clock", "0.00 s", 732, 254, 284, 43, fill=PAPER, weight=650)

    box("plot-label", "Displacement over time (mm)", 84, 338, 912, 35, stroke=PANEL, weight=700)
    origin, page_width, page_top, page_height = 133, 820, 389, 100
    box("zero", "", origin, page_top + page_height / 2 - 16.5, page_width, 33, fill=GRID, stroke=GRID,
        shape="path", path="M 0 .49 L 1 .49 L 1 .51 L 0 .51 Z")
    samples = [i / SAMPLE_RATE for i in range(DURATION * SAMPLE_RATE + 1)]
    # A narrow closed path keeps the prepared trace editable without selecting a picture.
    points = [(time/DURATION, .5 - .45*solution(time)[0]/RELEASE) for time in samples]
    band = [(x, y-.008) for x, y in points] + [(x, y+.008) for x, y in reversed(points)]
    trace = "M " + " L ".join(f"{x:.9f} {y:.9f}" for x, y in band) + " Z"
    box("prepared-trace", "", origin, page_top, page_width, page_height, fill=TEAL, stroke=TEAL,
        shape="path", path=trace)
    box("plot-cursor", "", origin-18, page_top, 36, page_height, fill=BLUE, stroke=BLUE,
        shape="path", path="M .48 0 L .52 0 L .52 1 L .48 1 Z")
    for second in range(0, 9, 2):
        box("time-" + str(second), f"{second} s", origin-33+page_width*second/8, 501, 66, 34,
            stroke=PANEL, text=MUTED, font=14)
    for value in (120, 0, -120):
        top = page_top + page_height*(.5-.45*value/120)-15
        box("scale-" + str(value), str(value), 54, top, 69, 30, stroke=PANEL, text=MUTED, font=14)

    displacement = expr("signal", "displacement")
    velocity = expr("signal", "velocity")
    travel = expr("mul", 700, displacement)
    time = expr("time")
    track("release-mass", "x", expr("add", 442, travel))
    track("spring-coils", "width", expr("add", 267, travel))
    track("x-value", "value", expr("mul", 1000, displacement), suffix=" mm", decimals=2)
    track("v-value", "value", expr("mul", 1000, velocity), suffix=" mm/s", decimals=2)
    track("sample-clock", "value", time, suffix=" s", decimals=2)
    track("plot-cursor", "x", expr("add", origin-18, expr("mul", page_width/DURATION, time)))
    records = [SampleMotionSignal(name, samples, lambda time, i=index: solution(time)[i])
               for index, name in enumerate(("displacement", "velocity"))]
    attachment = Edge("spring-span", "wall", "release-mass", EdgeParams=EdgeParams(
        direction="undirected", routing="straight", source_port="spring", target_port="spring"),
        EdgeStyleParams=EdgeStyleParams(opacity=0))
    source = Diagram(nodes, [attachment], id="damped-oscillator", title="Damped harmonic motion",
                     ThemeParams=ThemeParams(mode="paper", background=PAPER, foreground=INK, accent=TEAL),
                     EditorParams=EditorParams(inspector=False, height=680),
                     metadata={"reference": REFERENCE, "sample_rate_hz": SAMPLE_RATE,
                               "mass_kg": MASS, "stiffness_N_per_m": STIFFNESS, "damping_kg_per_s": DAMPING,
                               "initial_position_m": RELEASE, "initial_velocity_m_per_s": 0.})
    return WithMotion(source, MotionTimeline(DURATION, tracks, signals=records, fps=60))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    target = parser.parse_args().output
    target.mkdir(parents=True, exist_ok=True)
    document = build()
    Save(document, target / "damped-oscillator.diagram.json")
    Export(document, target / "damped-oscillator.html", mode="reader")
    for language, suffix in [("r", ".R"), ("python", ".py")]:
        (target / ("damped-oscillator" + suffix)).write_text(Code(document, language=language), encoding="utf-8")
