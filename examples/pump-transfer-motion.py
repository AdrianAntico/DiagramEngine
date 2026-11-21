"""Replay a planned pump handover using prepared, illustrative telemetry.

The 12-second teaching sequence is supplied as an explicit sample table. Flow
and pressure values are synthetic engineering examples, not field readings.
The two planned operator cues change the visible operating state. Opening the
reader does not actuate equipment or run a controller.
"""

import argparse
from pathlib import Path

from diagramengine import (
    Code, Diagram, Edge, EdgeParams, EdgeStyleParams, EditorParams, Export, MotionEvent,
    MotionExpression, MotionKeyframe, MotionSignal, MotionTimeline, MotionTrack, Node,
    NodeParams, NodeStyleParams, Port, Save, ThemeParams, WithMotion,
)


# (elapsed seconds, lead L/s, reserve L/s, discharge kPa)
SAMPLES = (
    (0, 61.8, 0.0, 242.6),
    (2, 62.6, 0.0, 243.3),
    (3.5, 59.1, 0.0, 240.2),
    (4, 55.3, 0.0, 232.8),
    (4.8, 37.4, 23.0, 214.6),
    (6.3, 19.1, 42.2, 224.1),
    (7.8, 5.4, 57.6, 236.7),
    (10, 0.0, 63.4, 245.4),
    (12, 0.0, 63.7, 246.0),
)

BG = "#edf3f4"
PANEL = "#ffffff"
INK = "#132a3c"
MUTED = "#476477"
LINE = "#b7cdd5"
TEAL = "#056979"
BLUE = "#234d87"
IDLE = "#93aab1"
PUMP_ACTIVE = "#d7edef"
PUMP_STANDBY = "#e9eff2"
TELEMETRY_BG = "#0f3441"
TELEMETRY_FG = "#dbf7f3"
TELEMETRY_LABEL = "#a8d0d5"
ALERT = "#96511d"
MARKER = "#f9cd90"


def plate(identity, label, x, y, width, height, *, fill=PANEL, color=INK, border=LINE,
          font=16, weight=600, opacity=1, z=0, shape="roundrect", path="", ports=()):
    return Node(
        identity, label, NodeParams=NodeParams(x=x, y=y, width=width, height=height,
                                              shape=shape, path=path, z_index=z),
        NodeStyleParams=NodeStyleParams(fill=fill, fill_opacity=opacity,
                                        border_color=border, border_width=1 if opacity else 0,
                                        color=color, font_family="Arial", font_size=font,
                                        font_weight=weight, radius=12, shadow=False),
        ports=ports,
    )


def text(identity, label, x, y, width, height, *, color=MUTED, font=15, weight=600):
    return plate(identity, label, x, y, width, height, color=color, font=font,
                 opacity=0, z=15, weight=weight, shape="rectangle")


def attached(identity, source, target, from_port, to_port, waypoints, *, active):
    return Edge(identity, source, target, EdgeParams=EdgeParams(
        routing="straight", source_port=from_port, target_port=to_port, arrow_size=6,
        waypoints=waypoints, z_index=8),
        EdgeStyleParams=EdgeStyleParams(color=TEAL if active else IDLE, width=3.4))


def derived(operation, *operands):
    return MotionExpression(operation, *operands)


def pump_transfer():
    enabled = derived("event", "reserve-enabled")
    released = derived("event", "lead-released")
    lead = derived("signal", "lead-flow")
    reserve = derived("signal", "reserve-flow")
    pressure = derived("signal", "discharge-pressure")
    total = derived("add", lead, reserve)
    phase = derived("if", released, "Reserve pump on duty",
                    derived("if", enabled, "Handover in progress", "Lead pump on duty"))
    pump_inputs = (Port("inlet", "left", direction="input", value_type="water"),
                   Port("outlet", "right", direction="output", value_type="water"))
    nodes = [
        plate("canvas", "", 0, 0, 1236, 774, fill=BG, border=BG, z=-20),
        text("kicker", "OPERATIONS TRAINING  /  DISTRIBUTION STATION", 30, 18, 1176, 32,
             color=TEAL, font=14, weight=700),
        text("headline", "Planned pump handover", 30, 50, 1176, 58, color=INK, font=45, weight=700),
        text("context", "Synthetic training telemetry  ·  A 12-second replay of flow and discharge pressure",
             30, 111, 1176, 30, font=17),
        plate("piping-panel", "", 30, 162, 762, 324, z=-5),
        text("piping-heading", "FLOW PATHS", 52, 174, 719, 35, color=TEAL, font=14, weight=700),
        plate("suction", "Suction header", 64, 290, 161, 58, fill="#e2edf0", font=17, z=7, ports=(
            Port("to-lead", "right", .24, direction="output", value_type="water"),
            Port("to-reserve", "right", .76, direction="output", value_type="water"))),
        plate("lead-pump", "Lead pump", 316, 224, 195, 54, fill=PUMP_ACTIVE, font=18, z=8, ports=pump_inputs),
        plate("reserve-pump", "Reserve pump", 316, 357, 195, 54, fill=PUMP_STANDBY, font=18, z=8,
              ports=pump_inputs),
        text("lead-status", "On duty", 316, 281, 195, 32, color=TEAL, font=14),
        text("reserve-status", "Standby", 316, 414, 195, 32, color=BLUE, font=14),
        plate("discharge", "Discharge", 595, 290, 164, 58, fill="#e2edf0", font=17, z=7, ports=(
            Port("lead-in", "left", .24, direction="input", value_type="water"),
            Port("reserve-in", "left", .76, direction="input", value_type="water"))),
        plate("readouts", "", 807, 162, 399, 324, fill=TELEMETRY_BG, border=TELEMETRY_BG, z=-5),
        text("readouts-heading", "LIVE AT THE DISCHARGE HEADER", 826, 175, 360, 34,
             color=TELEMETRY_LABEL, font=14, weight=700),
        plate("phase", "Lead pump on duty", 836, 216, 341, 53, fill="#155364", border="#2f7781",
              color=TELEMETRY_FG, font=20),
        plate("pressure", "242.6 kPa", 1003, 288, 174, 41, fill="#1a4654", border="#2b5967",
              color=TELEMETRY_FG, font=23),
        plate("flow", "61.8 L/s", 1003, 347, 174, 41, fill="#1a4654", border="#2b5967",
              color=TELEMETRY_FG, font=23),
        text("pressure-label", "Pressure", 826, 290, 162, 37, color=TELEMETRY_LABEL),
        text("flow-label", "Total flow", 826, 349, 162, 37, color=TELEMETRY_LABEL),
        text("progress", "0.0 s elapsed", 829, 412, 355, 44, color=TELEMETRY_FG, font=18),
        plate("strip", "", 30, 506, 1176, 232, z=-5),
        text("strip-heading", "DISCHARGE PRESSURE  /  kPa", 52, 519, 1134, 31,
             color=TEAL, font=14, weight=700),
    ]
    # Short, authored corners preserve the hydraulic presentation throughout playback.
    high_header, low_header = 290 + .24 * 58, 290 + .76 * 58
    high_pump, low_pump = 224 + 54 / 2, 357 + 54 / 2
    edges = [
        attached("lead.intake", "suction", "lead-pump", "to-lead", "inlet",
                 [(270, high_header), (270, high_pump)], active=True),
        attached("lead.delivery", "lead-pump", "discharge", "outlet", "lead-in",
                 [(552, high_pump), (552, high_header)], active=True),
        attached("reserve.intake", "suction", "reserve-pump", "to-reserve", "inlet",
                 [(270, low_header), (270, low_pump)], active=False),
        attached("reserve.delivery", "reserve-pump", "discharge", "outlet", "reserve-in",
                 [(552, low_pump), (552, low_header)], active=False),
    ]
    tracks = [
        MotionTrack("node", "lead-pump", "fill", expression=derived("if", released, PUMP_STANDBY, PUMP_ACTIVE)),
        MotionTrack("node", "reserve-pump", "fill", expression=derived("if", enabled, PUMP_ACTIVE, PUMP_STANDBY)),
        MotionTrack("node", "lead-status", "label", expression=derived("if", released, "Stopped",
                    derived("if", enabled, "Ramping down", "On duty"))),
        MotionTrack("node", "reserve-status", "label", expression=derived("if", released, "On duty",
                    derived("if", enabled, "Ramping up", "Standby"))),
        MotionTrack("node", "phase", "label", expression=phase),
        MotionTrack("node", "phase", "fill", expression=derived("if", released, "#155364",
                    derived("if", enabled, ALERT, "#155364"))),
        MotionTrack("node", "pressure", "value", expression=pressure, suffix=" kPa", decimals=1),
        MotionTrack("node", "flow", "value", expression=total, suffix=" L/s", decimals=1),
        MotionTrack("node", "progress", "value", expression=derived("time"), suffix=" s elapsed", decimals=1),
    ]
    for name in ("lead.intake", "lead.delivery"):
        tracks.append(MotionTrack("edge", name, "stroke", expression=derived("if", released, IDLE, TEAL)))
    for name in ("reserve.intake", "reserve.delivery"):
        tracks.append(MotionTrack("edge", name, "stroke", expression=derived("if", enabled, TEAL, IDLE)))

    x_start, y_top, graph_width, graph_height = 123, 565, 1022, 89
    lo, hi, duration = 210, 250, SAMPLES[-1][0]
    # The line and the live cursor share the declared axis. The line uses the
    # supplied points, while the native signal interpolates between samples.
    def y_fraction(value):
        return (hi - value) / (hi - lo)

    def stroke_path(identity, path, color):
        nodes.append(Node(identity, NodeParams=NodeParams(
            x=x_start, y=y_top, width=graph_width, height=graph_height, shape="path", path=path, z_index=3),
            NodeStyleParams=NodeStyleParams(fill=BG, fill_opacity=0, border_color=color,
                                            border_width=2 if identity == "pressure-trace" else .8, shadow=False)))

    for level in (210, 230, 250):
        y = y_fraction(level)
        stroke_path(f"grid.{level}", f"M 0 {y} L 1 {y}", LINE)
        nodes.append(text(f"scale.{level}", str(level), 54, y_top + graph_height * y - 15, 57, 30, font=13))
    path = "M " + " L ".join(f"{time / duration:.9f} {y_fraction(value):.9f}" for time, _, _, value in SAMPLES)
    stroke_path("pressure-trace", path, TEAL)
    for cue_time, cue_label, identity in [(0, "0 s", "start"), (4, "4 s  ·  Reserve enabled", "start-reserve"),
                                          (10, "10 s  ·  Lead released", "stop-lead"), (12, "12 s", "end")]:
        f = cue_time / duration
        stroke_path(f"cue-guide.{identity}", f"M {f} 0 L {f} 1", LINE)
        nodes.append(text(f"cue-label.{identity}", cue_label, x_start + graph_width * f - 93, 673,
                          186, 36, color=TEAL if cue_time in (4, 10) else MUTED, font=13))
    nodes.append(plate("pressure-cursor", "", x_start - 18, y_top + graph_height*y_fraction(SAMPLES[0][3]) - 15,
                       36, 30, fill=MARKER, border=ALERT, shape="path", z=10,
                       path="M .5 .28 L .66 .5 L .5 .72 L .34 .5 Z"))
    tracks.extend([
        MotionTrack("node", "pressure-cursor", "x", expression=derived(
            "add", x_start - 18, derived("mul", graph_width / duration, derived("time")))),
        MotionTrack("node", "pressure-cursor", "y", expression=derived(
            "add", y_top - 15, derived("mul", graph_height / (hi - lo), derived("sub", hi, pressure)))),
    ])
    three_series = ("lead-flow", "reserve-flow", "discharge-pressure")
    signals = [MotionSignal(signal_name, [MotionKeyframe(row[0], row[column]) for row in SAMPLES])
               for column, signal_name in enumerate(three_series, 1)]
    cues = [MotionEvent("reserve-enabled", 4, "Open reserve pump path"),
            MotionEvent("lead-released", 10, "Release lead pump")]
    document = Diagram(
        nodes, edges, id="pump-transfer", title="Planned pump handover",
        ThemeParams=ThemeParams(mode="paper", background=BG, foreground=INK, accent=TEAL,
                                grid_color=BG, muted=MUTED, font_family="Arial"),
        EditorParams=EditorParams(inspector=False, height=820),
        metadata={"provenance": "Synthetic training observations supplied by this example",
                  "columns": ["elapsed_seconds", "lead_flow_L_s", "reserve_flow_L_s", "discharge_pressure_kPa"],
                  "observations": [list(row) for row in SAMPLES],
                  "interpolation": "Linear between supplied samples"},
    )
    return WithMotion(document, MotionTimeline(duration, tracks, signals=signals, events=cues))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    result = pump_transfer()
    Save(result, args.output / "pump-transfer.diagram.json")
    Export(result, args.output / "pump-transfer.html", mode="reader")
    for language, suffix in [("python", ".py"), ("r", ".R")]:
        (args.output / ("pump-transfer" + suffix)).write_text(Code(result, language=language), encoding="utf-8")
