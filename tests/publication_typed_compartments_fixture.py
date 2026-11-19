"""Create professionally styled technical witnesses for host publication qualification."""
import argparse
from pathlib import Path

import diagramengine as de

FRAME = de.PublicationParams(width=1320, height=980, minimum_label=23)


def panel(identity, label, parent, x, y, details, footer="", kind="service"):
    return de.Node(
        identity, label,
        de.NodeParams(parent=parent, x=x, y=y, width=315, height=182),
        NodeStyleParams=de.NodeStyleParams(font_family="Arial", font_size=16),
        NodeContentParams=de.NodeContentParams(kind=kind, details=details, footer=footer),
        ports=[de.Port("in", side="left", direction="input"),
               de.Port("out", side="right", direction="output")],
        metadata={"calibration": [-0.0, 1.0000000000000002]},
    )


def boundary(identity, label, x, width):
    return de.Node(identity, label, de.NodeParams(shape="group", x=x, y=20, width=width, height=510))


def edge(identity, source, target):
    return de.Edge(identity, source, target, EdgeParams=de.EdgeParams(
        routing="orthogonal", source_port="out", target_port="in"))


def witnesses():
    collector = de.Diagram([
        boundary("edge", "Collection", 20, 365),
        boundary("process", "Gateway processing", 420, 720),
        boundary("delivery", "Durable export", 1190, 365),
        panel(1, "Collector agent", "edge", 24, 65,
              "Gather traces from application SDKs and forward the received spans to a gateway.",
              "Receivers are selected by the trace pipeline."),
        panel("1", "OTLP receiver", "process", 24, 65,
              "Accept trace requests over the configured OTLP transports, then hand accepted spans to the processor chain.",
              "This diagram shows one example trace pipeline."),
        panel("limit", "Memory limiter", "process", 372, 65,
              "Refuse new telemetry under configured memory pressure to help prevent collector exhaustion.",
              "The upstream sender can retry refused telemetry."),
        panel("sample", "Tail sampling", "process", 372, 294,
              "Choose whether to keep a trace after inspecting its collected spans and evaluating the declared sampling policies.",
              "Route every span from a trace to the same sampler."),
        panel("export", "Backend export", "delivery", 24, 65,
              "Send selected traces using an exporter with a queue and retry settings for temporary outages.",
              "A configured file-backed queue can survive restarts."),
    ], [edge(1, 1, "1"), edge("1", "1", "limit"), edge("sampler", "limit", "sample"),
        edge("delivery-path", "sample", "export")],
        id="collector-witness", title="Collector agent and gateway",
        ThemeParams=de.ThemeParams(mode="paper", font_family="Arial"))
    trace_model = de.Diagram([
        boundary("trace", "Trace data", 20, 1050),
        panel("resource", "Resource", "trace", 24, 70,
              "Associate telemetry with the service instance or other entity that produced it.",
              "Resource identification comes from supplied attributes.", "erd-entity"),
        panel("span", "Span", "trace", 365, 70,
              "Trace ID and span ID identify the operation. An optional parent span ID relates it to a parent operation.",
              "Preserve the original start and end timestamps.", "erd-entity"),
        panel("event", "Span event", "trace", 707, 70,
              "An event carries its own name, attributes and timestamp and belongs to a span.",
              "Event records can represent a meaningful instant.", "erd-entity"),
        panel("link", "Span link", "trace", 707, 284,
              "A link refers to a span context that can be part of the same trace or a different trace.",
              "Keep the supplied reference identifiers.", "erd-entity"),
    ], [edge("resource-to-span", "resource", "span"), edge("span-to-event", "span", "event"),
        edge("span-to-link", "span", "link")], id="trace-model-witness", title="OpenTelemetry trace records",
        ThemeParams=de.ThemeParams(mode="ink", font_family="Arial"))
    return {"collector": collector, "trace-model": trace_model}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True)
    for name, original in witnesses().items():
        path = args.output / name
        de.Save(original, path.with_suffix(".diagram.json"))
        book = de.ComposePublication(original, FRAME)
        de.Save(book, path.with_suffix(".book.json"))
        de.Export(book, path.with_suffix(".html"), mode="reader")


if __name__ == "__main__":
    main()
