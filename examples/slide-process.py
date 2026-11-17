"""An editable business-process fixture for Studio's slide-layout comparison."""
from math import nextafter
from pathlib import Path
import sys

from diagramengine import Diagram, Edge, EdgeParams, EdgeStyleParams, EditorParams
from diagramengine import LayoutParams, Node, NodeParams, NodeStyleParams, Save, ThemeParams

process_labels = [
    "Submit request", "Check budget", "Review purchase", "Approve request",
    "Issue order", "Record delivery", "Reconcile invoice", "Archive record", "Request correction",
]
telemetry_labels = [
    "Capture telemetry", "Normalize packet", "Check schema", "Partition stream",
    "Buffer", "Process signals", "Index events", "Store results",
    "Serve queries", "Monitor lag", "Quarantine packet",
]


def slide_process(telemetry=False):
    labels = telemetry_labels if telemetry else process_labels
    terminal = len(labels)-2
    navy, teal, amber = "#254463", "#12736f", "#8d4e20"
    nodes = []
    for index, label in enumerate(labels):
        branch = index == terminal+1
        color = amber if branch else teal if index in (0, terminal) else navy
        shape = "document" if branch else "diamond" if index == 2 else (
            "database" if telemetry and index == 7 else "roundrect"
        )
        n = Node("1" if branch else index+1, label,
                 NodeParams=NodeParams(x=40 + (3 if branch else index)*248, y=210 if branch else 60,
                                       width=170, height=70,
                                       shape=shape),
                 NodeStyleParams=NodeStyleParams(fill="#fff5e8" if branch else "#f7fcff", color=color,
                                                 border_color=color, font_size=16, shadow=False),
                 metadata={"zero":-0.0,"next":nextafter(1.0,2.0)} if index == 0 else {})
        nodes.append(n)
    def edge(source, target, label="", color=navy):
        return Edge(f"step-{source}-{target}", source, target, label,
                    EdgeParams=EdgeParams(routing="orthogonal"),
                    EdgeStyleParams=EdgeStyleParams(color=color, font_size=14, width=2))
    edges = [edge(i, i+1, ("Accepted" if telemetry else "Approved") if i == 3 else "")
             for i in range(1, terminal+1)]
    edges.append(edge(3, "1", "Invalid schema" if telemetry else "Needs changes", amber))
    return Diagram(id="slide-telemetry" if telemetry else "slide-process",
                   title="Telemetry processing" if telemetry else "Purchase approval", nodes=nodes, edges=edges,
                   ThemeParams=ThemeParams(mode="executive", foreground=navy, accent=teal),
                   LayoutParams=LayoutParams(rank_gap=72, gap=60),
                   EditorParams=EditorParams(minimap=False, grid_visible=False))


if __name__ == "__main__":
    destination = Path(sys.argv[1])
    destination.parent.mkdir(parents=True, exist_ok=True)
    Save(slide_process(telemetry="--telemetry" in sys.argv[2:]), destination)
