
"""Turn a diagram made of top-level groups into an editable overview/detail deck."""
from pathlib import Path
import hashlib
import json
import sys

from diagramengine import Diagram, DiagramDocument, Edge, EdgeParams, EdgeStyleParams, Export, LayoutParams, Node, NodeParams
from diagramengine import NodeStyleParams, Open, Port, Save, ThemeParams, Update


def overview_detail(source):
    diagram = Open(source)
    if diagram["format"] != "DiagramEngine":
        raise ValueError("Supply one native diagram.")
    layers = diagram["metadata"].get("diagramStudioLayers")
    if layers and any(not isinstance(layer, dict) or layer.get("visible") is not True for layer in layers):
        raise ValueError("Show every declared Studio layer before overview/detail publication.")
    nodes, edges = diagram["nodes"], diagram["edges"]
    index = {node["id"]: node for node in nodes}
    roots = [node for node in nodes if node["NodeParams"]["parent"] is None]
    if not 2 <= len(roots) <= 8 or any(root["NodeParams"]["shape"] != "group" for root in roots):
        raise ValueError("Use two to eight declared top-level groups.")

    identity = diagram["id"]
    typed_identity = ["string", identity] if isinstance(identity, str) else ["number", int(identity)]
    prefix = "pub-" + hashlib.sha256(json.dumps(typed_identity, ensure_ascii=True).encode("utf8")).hexdigest()[:24]
    used_ids = {identity}

    def view_id(suffix):
        candidate = prefix + "-" + suffix
        while candidate in used_ids:
            candidate = "p" + candidate
        used_ids.add(candidate)
        return candidate

    owner = {}
    for node in nodes:
        root = node
        while root["NodeParams"]["parent"] is not None:
            root = index[root["NodeParams"]["parent"]]
        owner[node["id"]] = root["id"]

    display, positions = [], {}
    ports = [Port(side, side=side) for side in ("left", "right", "top", "bottom")]
    for i, root in enumerate(roots):
        # Alternating row direction keeps a sequential workflow visually connected.
        row, column = divmod(i, 3)
        x = 340*(column if row % 2 == 0 else 2-column)
        positions[root["id"]] = (x, 175*row)
        display.append(Node(root["id"], root["label"],
                            NodeParams=NodeParams(x=x, y=175*row, width=280, height=88, shape="roundrect"),
                            NodeStyleParams=NodeStyleParams(font_size=23),
                            ports=ports, metadata={"source_group": root["id"]}))

    links = []
    for edge in edges:
        start, end = owner[edge["source"]], owner[edge["target"]]
        if start != end:
            a, b = positions[start], positions[end]
            if a[1] == b[1]:
                source, target = ("right", "left") if a[0] < b[0] else ("left", "right")
                caption_x, caption_y = 0, -68
            else:
                source, target = ("bottom", "top") if a[1] < b[1] else ("top", "bottom")
                caption_x, caption_y = 100, 0
            links.append(Edge(edge["id"], start, end, edge["label"],
                              EdgeParams=EdgeParams(routing="orthogonal", direction=edge["EdgeParams"]["direction"],
                                                    source_port=source, target_port=target,
                                                    label_offset_x=caption_x, label_offset_y=caption_y),
                              EdgeStyleParams=EdgeStyleParams(font_size=18, width=2),
                              metadata={"source_connection": edge["id"]}))

    theme = {"ThemeParams": ThemeParams(**diagram["ThemeParams"])}
    overview = Diagram(display, links, id=view_id("overview"), title="Overview", **theme)
    pages = [overview]
    for idx, root in enumerate(roots, start=1):
        section = {node_id for node_id, group_id in owner.items() if group_id == root["id"]}
        internal = [edge for edge in edges if edge["source"] in section and edge["target"] in section]
        page = Diagram([node for node in nodes if node["id"] in section], internal,
                       id=view_id("detail-" + str(idx)), title=root["label"],
                       LayoutParams=LayoutParams(**diagram["LayoutParams"]), **theme)
        base = root["NodeParams"]
        page = Update(page, target=root["id"], NodeParams=NodeParams(**{**base, "x": 0, "y": 0}))
        for edge in internal:
            params = edge["EdgeParams"]
            if params["waypoints"]:
                points = [[x-base["x"], y-base["y"]] for x, y in params["waypoints"]]
                page = Update(page, target=edge["id"], kind="edge",
                              EdgeParams=EdgeParams(**{**params, "waypoints": points}))
        pages.append(page)
    return DiagramDocument([*pages, diagram], title=diagram["title"])


if __name__ == "__main__":
    source, destination = map(Path, sys.argv[1:])
    generated = {destination.with_suffix(suffix).resolve()
                 for suffix in (".json", ".pptx", ".html", ".diagram.json", ".slides.json")}
    if source.resolve() in generated:
        raise ValueError("Choose an output basename that leaves the source file intact.")
    book = overview_detail(source)
    Save(book, destination.with_suffix(".json"))
    Export(book, destination.with_suffix(".pptx"))
    Export(book, destination.with_suffix(".html"), mode="reader")
