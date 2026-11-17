"""Prepare an editable release-evidence pipeline, then refine its review route in Studio."""
from math import nextafter
from pathlib import Path
import sys

from diagramengine import (
    Diagram, Edge, EdgeParams, EdgeStyleParams, EditorParams, Export, LayoutParams,
    Node, NodeParams, NodeStyleParams, Port, Save, ThemeParams,
)


def evidence_pipeline():
    navy, teal, amber = "#1c3657", "#087d80", "#a55c13"

    def step(identity, label, x, y, tone=navy, width=145, shape="roundrect", ports=()):
        return Node(
            identity, label, ports=ports,
            NodeParams=NodeParams(x=x, y=y, width=width, height=48, shape=shape),
            NodeStyleParams=NodeStyleParams(
                fill="#ffffff", color=tone, border_color=tone, border_width=1.5,
                shadow=False, radius=8, font_size=14,
            ),
        )

    def arrow(identity, source, target, label="", tone=navy, **params):
        return Edge(
            identity, source, target, label,
            EdgeParams=EdgeParams(routing="orthogonal", **params),
            EdgeStyleParams=EdgeStyleParams(color=tone, width=2, font_size=12),
        )

    outbound = Port("evidence", direction="output", value_type="release-evidence")
    inbound = Port("evidence", side="left", direction="input", value_type="release-evidence")
    lower = Port("below", side="bottom", direction="output")
    upper = Port("above", side="top", direction="input")
    left = Port("next", side="left", direction="output")
    right = Port("previous", side="right", direction="input")
    return Diagram(
        id="evidence-publication", title="Release evidence pipeline",
        ThemeParams=ThemeParams(mode="executive", accent=teal),
        LayoutParams=LayoutParams(grid=10),
        EditorParams=EditorParams(grid_visible=False, minimap=False),
        metadata={"illustrative": True, "zero": -0.0, "precision": nextafter(1.0, 2.0)},
        nodes=[
            step("submission", "Submit evidence", 80, 20, ports=[lower]),
            step("checksum", "Verify manifest", 310, 20),
            step("signoff", "Record sign-off", 570, 20),
            step("archive", "Archive receipt", 850, 20, teal, shape="database"),
            step(7, "Evidence", 80, 155, teal, width=100, ports=[outbound, upper]),
            step("7", "Review decision", 850, 155, teal, ports=[inbound, lower]),
            step("required", "Revise", 850, 468, amber, shape="terminator", ports=[upper, left]),
            step("reproduce", "Reproduce finding", 570, 468, amber, ports=[right, left]),
            step("correct", "Update evidence", 310, 468, amber, ports=[right, left]),
            step("return", "Resubmit", 80, 468, amber, shape="terminator", ports=[right]),
        ],
        edges=[
            arrow("log-input", "submission", "checksum"),
            arrow("log-signoff", "checksum", "signoff"),
            arrow("log-archive", "signoff", "archive"),
            arrow("review-route", 7, "7", "Reviewed evidence", teal,
                  source_port="evidence", target_port="evidence",
                  waypoints=[(400, 380), (560, 180)]),
            arrow("review-entry", "submission", 7, arrowhead="arrow", source_port="below", target_port="above"),
            arrow("revise", "7", "required", "Changes needed", amber, source_port="below", target_port="above"),
            arrow("reproduce", "required", "reproduce", tone=amber, source_port="next", target_port="previous"),
            arrow("correct", "reproduce", "correct", tone=amber, source_port="next", target_port="previous"),
            arrow("resubmit", "correct", "return", tone=amber, source_port="next", target_port="previous"),
        ],
    )


if __name__ == "__main__":
    output = Path(sys.argv[1])
    output.mkdir(parents=True, exist_ok=True)
    diagram = evidence_pipeline()
    Save(diagram, output / "release-evidence.json")
    Export(diagram, output / "release-evidence.html", format="html")
