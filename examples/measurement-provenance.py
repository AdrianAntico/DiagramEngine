"""An editable illustration of a laboratory measurement record and its provenance."""
from math import nextafter
from pathlib import Path
import sys

from diagramengine import (
    Code, Diagram, Edge, EdgeParams, EdgeStyleParams, EditorParams, Export, Node,
    NodeContentParams, NodeParams, NodeStyleParams, Port, Save, ThemeParams, ViewportParams,
)


def measurement_record():
    navy, teal, plum = "#253d62", "#0a6866", "#5c4179"

    def lane(identity, label, y, outline, fill):
        return Node(
            identity, label,
            NodeParams=NodeParams(x=35, y=y, width=1140, height=204, shape="group"),
            NodeStyleParams=NodeStyleParams(fill=fill, color=outline, border_color=outline,
                                            border_width=1, shadow=False, font_size=16),
        )

    def card(identity, title, lane_id, column, description, color, metadata=None, extra=()):
        ports = [
            Port("in", side="left", direction="input", value_type="MeasurementRecord"),
            Port("out", side="right", direction="output", value_type="MeasurementRecord"),
            *extra,
        ]
        return Node(
            identity, title, ports=ports, metadata=metadata or {},
            NodeParams=NodeParams(x=42+column*277, y=63, width=225, height=103, parent=lane_id),
            NodeContentParams=NodeContentParams(kind="service", details=description),
            NodeStyleParams=NodeStyleParams(fill="#ffffff", border_color=color, color=color,
                                            font_size=15, border_width=1.5, shadow=False),
        )

    def link(identity, source, target, color, *, source_port="out", target_port="in", dashed=False):
        return Edge(
            identity, source, target,
            EdgeParams=EdgeParams(routing="orthogonal", arrow_size=7,
                                  source_port=source_port, target_port=target_port),
            EdgeStyleParams=EdgeStyleParams(color=color, width=2, dash="dashed" if dashed else "solid"),
        )

    return Diagram(
        id="measurement-provenance", title="Measurement record and provenance",
        ThemeParams=ThemeParams(mode="scientific", foreground=navy, accent=teal),
        EditorParams=EditorParams(grid_visible=False, minimap=False, height=620),
        ViewportParams=ViewportParams(x=20, y=20, zoom=0.84),
        metadata={"scope":"Illustrative prepared records. No calibration, inference, or uncertainty calculation."},
        nodes=[
            lane("records", "Measurement record", 30, teal, "#edf8f6"),
            lane("proof", "Provenance and publication", 315, plum, "#f4eff8"),
            card("instrument", "Instrument reading", "records", 0, "Sensor T17\nUnit: degrees Celsius", teal),
            card("payload", "Raw record", "records", 1, "Reading: 20.03125\nKeep source precision", teal,
                 {"reading":20.03125,"unit":"degC","offset":-0.0,"scale":nextafter(1.0,2.0)}),
            card("validation", "Record check", "records", 2, "Confirm unit and ID\nKeep recorded values", teal),
            card("archive", "Observation archive", "records", 3, "Retain exact record\nVersion the attachment", teal,
                 extra=[Port("receipt", side="bottom", direction="output", value_type="MeasurementRecord")]),
            card("reference", "Reference certificate", "proof", 0, "Attach supplied file\nRecord certificate ID", plum),
            card("protocol", "Acquisition protocol", "proof", 1, "Record setup and time\nKeep method revision", plum),
            card("review", "Independent review", "proof", 2, "Trace claim to record\nCheck publication scope", plum),
            card("package", "Publication package", "proof", 3, "Record and provenance\nKeep native diagram", plum,
                 extra=[Port("record", side="top", direction="input", value_type="MeasurementRecord")]),
        ],
        edges=[
            link("read-to-raw","instrument","payload",teal),
            link("raw-to-check","payload","validation",teal),
            link("check-to-archive","validation","archive",teal),
            link("reference-to-protocol","reference","protocol",plum),
            link("protocol-to-review","protocol","review",plum),
            link("review-to-package","review","package",plum),
            link("archive-to-package","archive","package",teal,
                 source_port="receipt",target_port="record",dashed=True),
        ],
    )


if __name__ == "__main__":
    output = Path(sys.argv[1])
    output.mkdir(parents=True, exist_ok=True)
    diagram = measurement_record()
    Save(diagram, output / "measurement-provenance.json")
    Export(diagram, output / "measurement-provenance.html", format="html", mode="reader")
    (output / "measurement-provenance.R").write_text(Code(diagram, language="r"), encoding="utf-8")
