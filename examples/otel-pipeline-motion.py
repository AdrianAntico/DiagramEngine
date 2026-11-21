"""Replay a trace batch through an editable OpenTelemetry Collector pipeline.

The topology follows OpenTelemetry's published agent-to-gateway deployment.
The sample counts and event times are illustrative. This study neither
connects to a Collector nor exercises a live deployment.
"""

import argparse
from pathlib import Path

from diagramengine import (
    Code, Diagram, Edge, EdgeParams, EdgeStyleParams, EditorParams, Export, MotionEvent,
    MotionExpression, MotionKeyframe, MotionSignal, MotionTimeline, MotionTrack, Node,
    NodeParams, NodeStyleParams, Port, Save, ThemeParams, WithMotion,
)

REFERENCE = "https://opentelemetry.io/docs/collector/deploy/other/agent-to-gateway/"
# (elapsed seconds, agent queue, gateway accepted, backend accepted), in spans
READINGS = ((0, 0, 0, 0), (1, 12, 0, 0), (2, 32, 0, 0), (3, 64, 0, 0),
            (4, 0, 0, 0), (6, 0, 64, 0), (8, 0, 64, 64), (9, 0, 64, 64))

BG, PANEL, CARD = "#202333", "#292e44", "#303a54"
INK, MUTED, LINE = "#f2f3fc", "#bfc9e6", "#4e5c7a"
BLUE, MINT, GLOW, DORMANT = "#95b6ff", "#7de6c6", "#f5c585", "#7d8bab"


def shape(identity, label, x, y, width, height, *, fill=PANEL, border=LINE, color=INK,
          font=17, weight=600, opacity=1, alpha=1, z=1, ports=()):
    return Node(identity, label, NodeParams=NodeParams(x=x, y=y, width=width, height=height, z_index=z),
                NodeStyleParams=NodeStyleParams(fill=fill, border_color=border, color=color, font_size=font,
                                                font_weight=weight, shadow=False, fill_opacity=opacity, opacity=alpha,
                                                border_width=1 if opacity else 0, radius=12,
                                                font_family="Arial"), ports=ports)


def label(identity, text, x, y, width, height, *, color=MUTED, font=15, weight=600):
    return shape(identity, text, x, y, width, height, color=color, font=font,
                 weight=weight, opacity=0, z=10)


def telemetry_pipeline():
    op = MotionExpression
    sent = op("event", "batch-flushed")
    ack = op("event", "backend-accepted")
    time = op("time")
    stages = [
        ("service", "Instrumented app", "SDK produces spans", 61),
        ("agent", "Local Collector", "Host agent / OTLP", 354),
        ("gateway", "Gateway Collector", "Cluster ingress / OTLP", 647),
        ("backend", "Trace backend", "Stores accepted spans", 940),
    ]
    nodes = [
        shape("frame", "", 0, 0, 1208, 685, fill=BG, border=BG, z=-20),
        label("eyebrow", "OPENTELEMETRY  /  DATA PIPELINE", 28, 20, 1152, 36, color=BLUE, font=14, weight=700),
        label("heading", "From service to trace backend", 28, 53, 1152, 57, color=INK, font=43, weight=700),
        label("scope", "Agent-to-gateway topology  ·  Synthetic counts and timing",
              25, 113, 1158, 33, font=17),
        shape("transport-panel", "", 28, 163, 1152, 258, z=-5),
        label("transport-heading", "TRACE EXPORT PATH", 57, 175, 1094, 34, color=BLUE, font=14, weight=700),
        shape("status", "Collecting a batch on the local agent", 327, 364, 554, 41,
              fill="#35455f", border="#59708f", font=18),
        shape("counters", "", 28, 443, 1152, 168, z=-5),
        label("counter-h", "PREPARED COUNTERS  /  SPANS", 52, 450, 1104, 39, color=BLUE, font=14, weight=700),
        label("footer", "4 s  ·  Batch leaves local queue  |  8 s  ·  Backend acceptance recorded",
              48, 624, 1112, 38, font=15),
    ]
    for identity, title, detail, x in stages:
        ports = (Port("rx", "left", direction="input", value_type="spans"),
                 Port("tx", "right", direction="output", value_type="spans"))
        nodes.append(shape(identity, title, x, 225, 207, 61, fill=CARD, font=19,
                           border="#6d81a4", z=5, ports=ports))
        nodes.append(label(identity + ".detail", detail, x, 291, 207, 30, font=14))

    # The travelling token is an editorial representation of a prepared batch,
    # below the real attached transport links.
    nodes.append(shape("batch-token", "64 spans", 404, 323, 104, 31,
                       fill="#805c33", border=GLOW, font=14, alpha=0, z=9))
    for identity, title, x in [("queued", "Agent queue", 62), ("received", "Gateway accepted", 430),
                               ("written", "Backend accepted", 798)]:
        nodes.append(shape("counter." + identity, "0 spans", x, 499, 348, 52,
                           font=23, fill="#222b42", border="#57678c", color=MINT))
        nodes.append(label("counter." + identity + ".label", title, x, 555, 348, 32, font=15))
    edges = []
    for identity, source, target in [("sdk-otlp", "service", "agent"),
                                      ("agent-otlp", "agent", "gateway"),
                                      ("gateway-export", "gateway", "backend")]:
        edges.append(Edge(identity, source, target, EdgeParams=EdgeParams(
            routing="straight", source_port="tx", target_port="rx", arrow_size=7, z_index=8),
            EdgeStyleParams=EdgeStyleParams(color=BLUE if source == "service" else DORMANT, width=3.8)))
    tracks = [
        MotionTrack("node", "batch-token", "visible", expression=op("if", ack, False, sent)),
        MotionTrack("node", "batch-token", "opacity", expression=op("if", ack, 0, op("if", sent, 1, 0))),
        MotionTrack("node", "batch-token", "x", expression=op("add", 404,
                    op("mul", 145, op("max", 0, op("min", 4, op("sub", time, 4)))))),
        MotionTrack("node", "status", "label", expression=op("if", ack, "Backend confirmed 64 spans",
                    op("if", sent, "Batch export in progress", "Collecting a batch on the local agent"))),
        MotionTrack("node", "status", "fill", expression=op("if", ack, "#22544d",
                    op("if", sent, "#79552d", "#35455f"))),
        MotionTrack("edge", "agent-otlp", "stroke", expression=op("if", sent, BLUE, DORMANT)),
        MotionTrack("edge", "gateway-export", "stroke", expression=op("if", ack, MINT,
                    op("if", sent, GLOW, DORMANT))),
    ]
    signals = []
    for index, name in enumerate(("queued", "received", "written"), start=1):
        signals.append(MotionSignal(name, [MotionKeyframe(row[0], row[index]) for row in READINGS],
                                    interpolation="step"))
        tracks.append(MotionTrack("node", "counter." + name, "value",
                                  expression=op("signal", name), suffix=" spans"))
    cues = [MotionEvent("batch-flushed", 4, "Prepared local batch flushed"),
            MotionEvent("backend-accepted", 8, "Backend acceptance recorded")]
    doc = Diagram(nodes, edges, id="otel-trace-pipeline", title="From service to trace backend",
                  ThemeParams=ThemeParams(mode="ink", background=BG, foreground=INK, accent=BLUE,
                                          grid_color=BG, muted=MUTED, font_family="Arial"),
                  EditorParams=EditorParams(height=760, inspector=False),
                  metadata={"topology_source": REFERENCE, "scope": "Illustrative trace-only subset of the public topology",
                            "provenance": "Synthetic counts and elapsed seconds prepared for this example",
                            "fields": ["seconds", "agent_queue_spans", "gateway_accepted_spans", "backend_accepted_spans"],
                            "prepared_samples": [list(row) for row in READINGS]})
    return WithMotion(doc, MotionTimeline(9, tracks, signals=signals, events=cues))


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    document = telemetry_pipeline()
    Save(document, args.output / "otel-trace-pipeline.diagram.json")
    Export(document, args.output / "otel-trace-pipeline.html", mode="reader")
    for language, suffix in (("python", ".py"), ("r", ".R")):
        (args.output / ("otel-trace-pipeline" + suffix)).write_text(Code(document, language=language), encoding="utf-8")
