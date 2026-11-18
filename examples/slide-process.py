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


def grouped_process(authored_handoff=False):
    stages = [
        ("capture", "Receive and normalize", "Receive", "Normalize"),
        ("quality", "Validate input", "Check schema", "Assign status"),
        ("storage", "Persist accepted data", "Partition", "Store"),
        ("delivery", "Publish telemetry", "Index", "Serve"),
    ]
    if authored_handoff:
        stages.extend([("alert", "Watch production", "Watch", "Notify"),
                       ("review", "Review telemetry", "Inspect", "Close")])
    nodes, edges = [], []
    for index, (group, title, start, end) in enumerate(stages):
        x = 80 + index*560
        nodes.append(Node(group, title, NodeParams=NodeParams(x=x, y=65, width=420, height=206, shape="group"),
                          NodeStyleParams=NodeStyleParams(fill="#e7f3f3", border_color="#467878", font_size=18)))
        parent = group
        shift = 0
        if index == 1:
            parent, shift = "quality-checks", 10
            nodes.append(Node(parent, "Checks", NodeParams=NodeParams(parent=group, x=10, y=48, width=400,
                                                                       height=149, shape="group"),
                              NodeStyleParams=NodeStyleParams(fill="#f3f8fd", border_color="#6382a5", font_size=16)))
        a = index+1
        b = "1" if index == 0 else group+"-output"
        for id_, label, left in [(a,start,34), (b,end,248)]:
            nodes.append(Node(id_, label, NodeParams=NodeParams(parent=parent, x=left-shift, y=102-(48 if shift else 0),
                                                               width=135, height=58, shape="roundrect"),
                              NodeStyleParams=NodeStyleParams(fill="#ffffff", border_color="#315b77", font_size=16),
                              metadata={"zero":-0.0,"next":nextafter(1.0,2.0)} if index==0 and id_==1 else {}))
        edges.append(Edge(group+"-route",a,b,"Raw stream" if index==0 else "",EdgeParams=EdgeParams(routing="orthogonal",
                          label_offset_y=-25 if index==0 else 0,
                          waypoints=[[x+191,187],[x+215,187]] if index==0 else []),
                          EdgeStyleParams=EdgeStyleParams(color="#276080",font_size=14)))
        if index:
            previous = "1" if index == 1 else stages[index-1][0]+"-output"
            authored = authored_handoff and index == 1
            edges.append(Edge(group+"-input",previous,a,"Normalized events" if authored else "",
                              EdgeParams=EdgeParams(routing="orthogonal",
                                                    waypoints=[[530,186],[570,186]] if authored else [],
                                                    label_offset_y=-18 if authored else 0),
                              EdgeStyleParams=EdgeStyleParams(color="#276080",font_size=14)))
    return Diagram(id="slide-grouped", title="Telemetry handoff", nodes=nodes, edges=edges,
                   ThemeParams=ThemeParams(mode="executive",foreground="#254463",accent="#12736f"),
                   LayoutParams=LayoutParams(rank_gap=76,gap=64),
                   EditorParams=EditorParams(minimap=False,grid_visible=False))


def independent_processes():
    nodes = [
        Node(1, "Purchase request", NodeParams=NodeParams(x=80, y=100),
             metadata={"zero": -0.0, "ulp": 1.0000000000000002}),
        Node("review", "Review approval", NodeParams=NodeParams(x=480, y=170)),
        Node("1", "Scheduled inventory", NodeParams=NodeParams(x=4200, y=130)),
        Node("archive", "Archive snapshot", NodeParams=NodeParams(x=4600, y=200)),
    ]
    edges = [
        Edge("approve", 1, "review", "Review",
             EdgeParams=EdgeParams(routing="orthogonal", waypoints=[[360, 145], [360, 215]])),
        Edge("retain", "1", "archive", "Retain", EdgeParams=EdgeParams(routing="orthogonal")),
    ]
    return Diagram(nodes, edges, id="publication-independent", title="Independent operating procedures")


if __name__ == "__main__":
    destination = Path(sys.argv[1])
    destination.parent.mkdir(parents=True, exist_ok=True)
    options = sys.argv[2:]
    if "--independent" in options:
        diagram = independent_processes()
    elif "--grouped" in options or "--authored-handoff" in options:
        diagram = grouped_process(authored_handoff="--authored-handoff" in options)
    else:
        diagram = slide_process(telemetry="--telemetry" in options)
    Save(diagram, destination)
