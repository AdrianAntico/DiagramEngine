from pathlib import Path
import sys

from diagramengine import Diagram, Edge, EdgeParams, Export, Node, NodeParams, NodeStyleParams, Port, ThemeParams

phases = {
    "Intake": ["Receive release request", "Confirm owner", "Record scope", "Check prerequisites", "Schedule review"],
    "Technical review": ["Review changes", "Run integration tests", "Check dependencies", "Validate rollback", "Record technical sign-off"],
    "Business approval": ["Review release notes", "Check customer impact", "Confirm support plan", "Approve go-live window", "Authorize release"],
    "Publication": ["Tag approved version", "Publish artifacts", "Notify support", "Monitor first use", "Close release record"],
}
nodes, edges = [], []
for row, (phase, labels) in enumerate(phases.items()):
    parent = f"phase-{row + 1}"
    nodes.append(Node(parent, phase, NodeParams=NodeParams(
        shape="group", x=24, y=24 + 155 * row, width=1090, height=125),
        NodeStyleParams=NodeStyleParams(fill="#f6f9ff", border_color="#a7b9d6", shadow=False)))
    for offset, label in enumerate(labels):
        index = row * 5 + offset + 1
        column = 4 - offset if row % 2 else offset
        source = "bottom" if offset == 4 else ("left" if row % 2 else "right")
        target = "top" if offset == 0 else ("right" if row % 2 else "left")
        nodes.append(Node(f"step-{index}", label, NodeParams=NodeParams(
            parent=parent, shape="terminator" if index in (1, 20) else "roundrect",
            x=51 + 210 * column, y=45, width=185, height=56),
            NodeStyleParams=NodeStyleParams(font_size=15, font_weight=600, shadow=False),
            ports=[Port("input", side=target, direction="input"), Port("output", side=source, direction="output")]))
        if index > 1:
            edges.append(Edge(f"flow-{index - 1}", f"step-{index - 1}", f"step-{index}",
                EdgeParams=EdgeParams(routing="straight", source_port="output", target_port="input")))
diagram = Diagram(nodes, edges, title="Release approval from request to publication", id="release-approval",
                  ThemeParams=ThemeParams(accent="#27528a", background="#ffffff"))
output = Path(sys.argv[1] if len(sys.argv) > 1 else "release-approval.html")
Export(diagram, output)
Export(diagram, output.with_suffix(".pptx"))
