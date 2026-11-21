"""Replay two explicitly prepared inspection outcomes in a manufacturing cell."""

import argparse
from pathlib import Path

from diagramengine import (
    Code, Diagram, Edge, EdgeParams, EdgeStyleParams, EditorParams, Export, MotionEvent,
    MotionExpression, MotionKeyframe, MotionTimeline, MotionTrack, Node, NodeParams,
    NodeStyleParams, Port, Save, ThemeParams, WithMotion,
)


BG, PLATE, OUTLINE, INK = "#0d1927", "#142739", "#31465c", "#ecf5ff"
DIM, BLUE, GREEN, AMBER = "#9aafc5", "#58c3f3", "#48d4ac", "#ffbf72"
READINGS = {"part-a": 6.10, "part-b": 6.28}
LOWER, UPPER = 5.8, 6.2


def build():
    nodes, edges, tracks = [], [], []

    def box(identity, label, x, y, width, height, *, fill=PLATE, line=OUTLINE, text=INK,
            size=17, weight=600, shape="roundrect", ports=(), z=0):
        nodes.append(Node(
            identity, label, NodeParams=NodeParams(x=x, y=y, width=width, height=height, shape=shape, z_index=z),
            NodeStyleParams=NodeStyleParams(fill=fill, border_color=line, color=text, font_size=size,
                                           font_weight=weight, shadow=False),
            ports=ports,
        ))

    def text(identity, label, x, y, width, height, *, size=16, color=DIM):
        box(identity, label, x, y, width, height, fill=BG, line=BG, text=color, size=size)

    def connection(identity, origin, target, destination="in", points=()):
        edges.append(Edge(
            identity, origin, target,
            EdgeParams=EdgeParams(source_port="out", target_port=destination,
                                  routing="orthogonal", waypoints=list(points)),
            EdgeStyleParams=EdgeStyleParams(color=DIM, width=2),
        ))

    def frames(identity, prop, values, style="linear"):
        tracks.append(MotionTrack("node", identity, prop, [MotionKeyframe(time, value)
                                  for time, value in values], interpolation=style))

    def indicator(identity, kind, value, **formatting):
        tracks.append(MotionTrack("node", identity, kind, expression=value, **formatting))

    box("backdrop", "", 0, 0, 1150, 596, fill=BG, line=BG, z=-20)
    text("heading", "Dimensional inspection cell", 48, 21, 1050, 57, size=41, color=INK)
    text("sub", "Prepared training replay · Two parts and a documented diameter limit", 48, 83, 1050, 32, size=17)
    text("lane-label", "MATERIAL FLOW", 44, 134, 300, 34, size=15, color=BLUE)
    box("load", "Load", 72, 219, 165, 82, ports=[Port("out", side="right", direction="output")])
    box("measure", "Measure Ø", 330, 219, 184, 82, fill="#193650", line=BLUE,
        ports=[Port("in", side="left", direction="input"), Port("out", side="right", direction="output")])
    box("sort", "Accept or divert", 621, 219, 190, 82,
        ports=[Port("in", side="left", direction="input"), Port("out", side="right", direction="output")])
    box("finished", "Finished", 902, 160, 185, 62, fill="#153747", line=GREEN,
        ports=[Port("in", side="left", direction="input")])
    box("review", "Review", 902, 311, 185, 62, fill="#3d2c20", line=AMBER,
        ports=[Port("in", side="left", direction="input")])
    connection("load-measure", "load", "measure")
    connection("measure-sort", "measure", "sort")
    connection("sort-finished", "sort", "finished", points=[(850, 260), (850, 191)])
    connection("sort-review", "sort", "review", points=[(850, 260), (850, 342)])
    for identity, tag, fill in [("part-a", "A", GREEN), ("part-b", "B", AMBER)]:
        box(identity, tag, 128, 170, 46, 35, fill=fill, line=fill, text=BG, size=19, weight=740)
    for identity, offset, end_y in [("part-a", 0, 112), ("part-b", 6, 384)]:
        frames(identity, "x", [(offset+t, x) for t, x in
                              [(0, 128), (2, 398), (3, 398), (4, 693), (5, 965)]])
        frames(identity, "y", [(offset, 170), (offset+4, 170), (offset+4.7, end_y)])
        horizon = 6 if offset == 0 else 12
        frames(identity, "visible", [(0, offset == 0), (horizon, False)] if not offset
               else [(0, False), (offset, True), (horizon, False)], "step")

    box("measurement-panel", "", 65, 420, 1020, 125)
    box("status", "Waiting for measurement", 93, 447, 370, 62, fill="#22394d", line=OUTLINE, size=20)
    box("diameter", "—", 483, 447, 176, 62, fill="#162b40", line=BLUE, size=21)
    box("limit", f"Accepted Ø {LOWER:.1f}–{UPPER:.1f} mm", 680, 447, 376, 62, fill=PLATE, line=OUTLINE, size=17)
    expression = MotionExpression
    a = expression("event", "measure-a")
    b = expression("event", "measure-b")
    settling = expression("event", "load-b")
    outcome = {part:"Within limit" if LOWER <= value <= UPPER else "Over limit · review"
               for part, value in READINGS.items()}
    indicator("status", "label", expression("if", b, outcome["part-b"],
              expression("if", settling, "Waiting for measurement", expression("if", a, outcome["part-a"],
              "Waiting for measurement"))))
    indicator("diameter", "label", expression("if", b, f'{READINGS["part-b"]:.2f} mm',
              expression("if", settling, "—", expression("if", a, f'{READINGS["part-a"]:.2f} mm', "—"))))
    accepted = expression("if", settling, False, a)
    indicator("status", "fill", expression("if", b, "#553a23",
              expression("if", accepted, "#17483f", "#22394d")))
    for edge, state, color in [("sort-finished", accepted, GREEN), ("sort-review", b, AMBER)]:
        tracks.append(MotionTrack("edge", edge, "stroke", expression=expression("if", state, color, DIM)))
    native = Diagram(nodes, edges, id="inspection-cell-motion", title="Dimensional inspection cell",
                     ThemeParams=ThemeParams(mode="ink", background=BG, grid_color=BG,
                                             foreground=INK, accent=BLUE, muted=DIM),
                     EditorParams=EditorParams(inspector=False, height=690),
                     metadata={"sample_provenance":"Synthetic training measurements",
                               "diameters_mm": READINGS, "lower_mm": LOWER, "upper_mm": UPPER})
    events = [MotionEvent("measure-a", 2, "A measured"), MotionEvent("load-b", 6, "B loaded"),
              MotionEvent("measure-b", 8, "B measured")]
    return WithMotion(native, MotionTimeline(12, tracks, events=events))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    output = parser.parse_args().output
    output.mkdir(parents=True, exist_ok=True)
    diagram = build()
    Save(diagram, output / "inspection-cell.diagram.json")
    Export(diagram, output / "inspection-cell.html", mode="reader")
    for language, suffix in [("r", ".R"), ("python", ".py")]:
        (output / ("inspection-cell" + suffix)).write_text(Code(diagram, language=language), encoding="utf-8")
