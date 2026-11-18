
"""Publish top-level groups or independent workflows as editable detail pages."""
from pathlib import Path
import hashlib
import json
import sys

from diagramengine import Diagram, DiagramDocument, Edge, EdgeParams, EdgeStyleParams, Export, LayoutParams, Node, NodeParams
from diagramengine import NodeStyleParams, Open, Port, Save, ThemeParams


def independent_workflows(nodes, edges):
    """Use only explicitly supplied links to find weakly connected components."""
    neighbors = {node["id"]: [] for node in nodes}
    for edge in edges:
        source, target = edge["source"], edge["target"]
        neighbors[source].append(target)
        neighbors[target].append(source)

    seen, components = set(), []
    for node in nodes:
        identity = node["id"]
        if identity in seen:
            continue
        pending = [identity]
        seen.add(identity)
        for member in pending:
            for peer in neighbors[member]:
                if peer not in seen:
                    seen.add(peer)
                    pending.append(peer)
        components.append(pending)
    return components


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
    grouped = all(root["NodeParams"]["shape"] == "group" for root in roots)
    flat = len(roots) == len(nodes) and all(root["NodeParams"]["shape"] != "group" for root in roots)
    if grouped and 2 <= len(roots) <= 8:
        owner = {}
        for node in nodes:
            root = node
            while root["NodeParams"]["parent"] is not None:
                root = index[root["NodeParams"]["parent"]]
            owner[node["id"]] = root["id"]
        sections = [(root["id"], root["label"]) for root in roots]
    elif flat:
        components = independent_workflows(nodes, edges)
        if not 2 <= len(components) <= 8:
            raise ValueError("Use two to eight declared top-level groups or independent ungrouped workflows.")
        owner, sections = {}, []
        for i, members in enumerate(components, 1):
            representative = members[0]
            lines = index[representative]["label"].strip().splitlines()
            sections.append((representative, lines[0][:60] if lines else f"Workflow {i}"))
            owner.update((identity, representative) for identity in members)
    else:
        raise ValueError("Use two to eight declared top-level groups or independent ungrouped workflows.")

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

    display, positions = [], {}
    ports = [Port(side, side=side) for side in ("left", "right", "top", "bottom")]
    for i, (section_id, title) in enumerate(sections):
        # Alternating row direction keeps a sequential workflow visually connected.
        row, column = divmod(i, 3)
        x = 340*(column if row % 2 == 0 else 2-column)
        positions[section_id] = (x, 175*row)
        display.append(Node(section_id, title,
                            NodeParams=NodeParams(x=x, y=175*row, width=280, height=88, shape="roundrect"),
                            NodeStyleParams=NodeStyleParams(font_size=23),
                            ports=ports, metadata={"source_group" if grouped else "source_node": section_id}))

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
    for idx, (section_id, title) in enumerate(sections, start=1):
        section = {node_id for node_id, group_id in owner.items() if group_id == section_id}
        members = [node for node in nodes if node["id"] in section]
        internal = [edge for edge in edges if edge["source"] in section and edge["target"] in section]
        if grouped:
            base = index[section_id]["NodeParams"]
            dx, dy = base["x"], base["y"]
            moved = {section_id}
        else:
            dx = min(node["NodeParams"]["x"] for node in members)
            dy = min(node["NodeParams"]["y"] for node in members)
            moved = section

        def translated(x, y):
            return [x - dx if dx else x, y - dy if dy else y]

        detail_nodes = []
        for node in members:
            if node["id"] in moved:
                params = node["NodeParams"]
                x, y = translated(params["x"], params["y"])
                node = {**node, "NodeParams": {**params, "x": x, "y": y}}
            detail_nodes.append(node)

        detail_edges = []
        for edge in internal:
            params = edge["EdgeParams"]
            if params["waypoints"]:
                points = [translated(x, y) for x, y in params["waypoints"]]
                edge = {**edge, "EdgeParams": {**params, "waypoints": points}}
            detail_edges.append(edge)
        pages.append(Diagram(detail_nodes, detail_edges, id=view_id(f"detail-{idx}"), title=title,
                             LayoutParams=LayoutParams(**diagram["LayoutParams"]), **theme))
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
