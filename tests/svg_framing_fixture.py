"""Prepared SVG framing witnesses: translation, curves, loops, ports and effects."""
from pathlib import Path
import sys
from diagramengine import Diagram, Edge, EdgeParams, EdgeStyleParams, Export, Node, NodeParams, NodeStyleParams, Port, Save, Update


def fixture():
    return Diagram([
        Node(1, "Prepared source", NodeParams=NodeParams(x=400, y=300, width=180, height=90),
             ports=[Port("out", side="top", direction="output", label="Prepared observations and their exact provenance reference"),
                    Port("return", side="left", direction="input")]),
        Node("1", "Supplied result", NodeParams=NodeParams(x=800, y=480, width=180, height=90),
             ports=[Port("in", side="left", direction="input")],
             NodeStyleParams=NodeStyleParams(glow_color="#22bbaa", glow_radius=28, halo_color="#3366cc", halo_radius=20,
                                             shadow_color="#223344", shadow_radius=20, shadow_x=20, shadow_y=12)),
    ], [
        Edge("curve", 1, "1", "Supplied relationship", EdgeParams=EdgeParams(routing="curve", source_port="out", target_port="in")),
        Edge("loop", 1, 1, "Explicit recheck", EdgeParams=EdgeParams(routing="curve", source_port="out", target_port="return")),
        Edge("route", 1, "1", "Authored trace", EdgeParams=EdgeParams(routing="orthogonal", source_port="out", target_port="in",
                                                                       waypoints=[[650, 950], [1020, 950]]),
             EdgeStyleParams=EdgeStyleParams(glow_color="#22bbaa", glow_radius=18)),
    ], id="svg-framing", title="Prepared SVG framing witness", metadata={"zero": -0.0, "ulp": 1.0000000000000002})


if __name__ == "__main__":
    root = Path(sys.argv[1]); root.mkdir(parents=True, exist_ok=False)
    for name, dx, dy in [("base", 0, 0), ("shifted", 10000, -4000)]:
        d = fixture()
        if dx or dy:
            for node in list(d["nodes"]):
                p = node["NodeParams"]
                d = Update(d, target=node["id"], NodeParams=NodeParams(**{**p, "x": p["x"] + dx, "y": p["y"] + dy}))
            edge = next(e for e in d["edges"] if e["id"] == "route"); p = edge["EdgeParams"]
            d = Update(d, target="route", kind="edge", EdgeParams=EdgeParams(**{**p, "waypoints": [[x+dx, y+dy] for x, y in p["waypoints"]]}))
        Save(d, root / (name + ".json")); Export(d, root / (name + ".html"))
    port_diagram = Diagram([fixture()["nodes"][0]], id="port-only", title="Prepared port-label witness")
    Save(port_diagram, root / "port-only.json"); Export(port_diagram, root / "port-only.html")
