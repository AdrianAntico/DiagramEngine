
"""Publish groups, independent workflows or connected sections as editable detail pages."""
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


def connected_sections(nodes, edges):
    """Split by authored position, favoring readable frames with fewer cut connections."""
    geometry = {node["id"]: node["NodeParams"] for node in nodes}

    def framing(ids):
        boxes = [geometry[identity] for identity in ids]
        width = max(p["x"] + p["width"] for p in boxes) - min(p["x"] for p in boxes)
        height = max(p["y"] + p["height"] for p in boxes) - min(p["y"] for p in boxes)
        return max((width + 80) / 1080, (height + 80) / 608)

    sections = [[node["id"] for node in nodes]]
    while len(sections) < 8:
        largest = max(range(len(sections)), key=lambda i: len(sections[i]))
        members = sections[largest]
        if len(members) <= 8:
            break
        included = set(members)
        links = [(edge["source"], edge["target"]) for edge in edges
                 if edge["source"] in included and edge["target"] in included]
        candidates = []
        for axis, other in (("x", "y"), ("y", "x")):
            ordered = sorted(members, key=lambda identity: (geometry[identity][axis], geometry[identity][other]))
            for cut in range(len(members) // 3, 2 * len(members) // 3 + 1):
                first, second = ordered[:cut], ordered[cut:]
                part = set(first)
                severed = sum((start in part) != (end in part) for start, end in links)
                a, b = framing(first), framing(second)
                cost = max(a, b) * (1 + severed / max(1, len(links)))
                candidates.append(((cost, severed, a + b, abs(len(first) - len(second))), first, second))
        _, first, second = min(candidates, key=lambda choice: choice[0])
        sections[largest:largest + 1] = [first, second]
    return sections


def overview_links(edges, owner, positions, summarize):
    pairs = {}
    for edge in edges:
        start, end = owner[edge["source"]], owner[edge["target"]]
        if start == end:
            continue
        direction = edge["EdgeParams"]["direction"]
        if not summarize:
            pairs[edge["id"]] = (start, end, [(edge, direction)])
            continue
        if positions[start] > positions[end]:
            start, end = end, start
            direction = "reverse" if direction == "directed" else direction
        if (start, end) not in pairs:
            pairs[start, end] = (start, end, [])
        pairs[start, end][2].append((edge, direction))

    for start, end, records in pairs.values():
        representative, direction = records[0]
        label, metadata = representative["label"], {"source_connection": representative["id"]}
        if summarize:
            directions = {flow for _, flow in records} - {"undirected"}
            direction = ("bidirectional" if "bidirectional" in directions or len(directions) == 2
                         else next(iter(directions), "undirected"))
            label = f"{len(records)} {'link' if len(records) == 1 else 'links'}"
            metadata = {"source_connections": [edge["id"] for edge, _ in records]}
        if direction == "reverse":
            start, end, direction = end, start, "directed"
        yield representative["id"], start, end, direction, label, metadata


def directed_section_order(sections, edges, owner):
    """Place supplied directions forward where the section graph permits."""
    pending = {identity: set() for identity, _ in sections}
    for edge in edges:
        start, end = owner[edge["source"]], owner[edge["target"]]
        direction = edge["EdgeParams"]["direction"]
        if start != end and direction in ("directed", "bidirectional"):
            pending[end].add(start)
            if direction == "bidirectional":
                pending[start].add(end)
    ordered = []
    while pending:
        ready = next((entry for entry in sections if entry[0] in pending and not pending[entry[0]]), None)
        if ready is None:
            return sections
        ordered.append(ready)
        del pending[ready[0]]
        for dependencies in pending.values():
            dependencies.discard(ready[0])
    return ordered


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
    wrapper = None
    if grouped and len(roots) == 1:
        outer = roots[0]
        children = [node for node in nodes if node["NodeParams"]["parent"] == outer["id"]]
        if (2 <= len(children) <= 8 and sum(child["NodeParams"]["shape"] == "group" for child in children) >= 2
                and all(outer["id"] not in (edge["source"], edge["target"]) for edge in edges)):
            wrapper, roots = outer, children
    flat = len(roots) == len(nodes) and all(root["NodeParams"]["shape"] != "group" for root in roots)
    connected = False
    refusal = "Use two to eight declared groups at the top level or inside one outer group with no attached links, independent ungrouped workflows, or a connected ungrouped diagram with 9–75 nodes and up to 300 connections."
    if grouped and 2 <= len(roots) <= 8:
        owner = {}
        boundary = None if wrapper is None else wrapper["id"]
        for node in nodes:
            if node is wrapper:
                continue
            root = node
            while root["NodeParams"]["parent"] != boundary:
                root = index[root["NodeParams"]["parent"]]
            owner[node["id"]] = root["id"]
        sections = [(root["id"], root["label"]) for root in roots]
    elif flat:
        components = independent_workflows(nodes, edges)
        connected = len(components) == 1 and 9 <= len(nodes) <= 75 and len(edges) <= 300
        if connected:
            components = connected_sections(nodes, edges)
        if not 2 <= len(components) <= 8:
            raise ValueError(refusal)
        owner, sections = {}, []
        for i, members in enumerate(components, 1):
            representative = members[0]
            lines = index[representative]["label"].strip().splitlines()
            title = lines[0][:60] if lines else f"Workflow {i}"
            sections.append((representative, f"Section {i} · {title}" if connected else title))
            owner.update((identity, representative) for identity in members)
    else:
        raise ValueError(refusal)

    if wrapper is not None:
        sections = directed_section_order(sections, edges, owner)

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
    sides = ("left", "right", "top", "bottom")
    ports = Port(id=sides, side=sides)
    for i, (section_id, title) in enumerate(sections):
        # Alternating row direction keeps a sequential workflow visually connected.
        row, column = divmod(i, 3)
        step = 420 if wrapper is not None else 400 if connected else 340
        x = step * (column if row % 2 == 0 else 2-column)
        positions[section_id] = (x, 175*row)
        display.append(Node(section_id, title,
                            NodeParams=NodeParams(x=x, y=175*row, width=280, height=88, shape="roundrect"),
                            NodeStyleParams=NodeStyleParams(font_size=23),
                            ports=ports, metadata={"source_group" if index[section_id]["NodeParams"]["shape"] == "group" else "source_node": section_id}))

    links = []
    summarize = connected or wrapper is not None
    for edge_id, start, end, direction, label, metadata in overview_links(edges, owner, positions, summarize):
        a, b = positions[start], positions[end]
        if a[1] == b[1]:
            source_port, target_port = ("right", "left") if a[0] < b[0] else ("left", "right")
            caption_x, caption_y = 0, -68
        else:
            source_port, target_port = ("bottom", "top") if a[1] < b[1] else ("top", "bottom")
            caption_x, caption_y = 100, 0
        links.append(Edge(edge_id, start, end, label,
                          EdgeParams=EdgeParams(routing="orthogonal", direction=direction,
                                                source_port=source_port, target_port=target_port,
                                                label_offset_x=0 if summarize else caption_x,
                                                label_offset_y=0 if summarize else caption_y),
                          EdgeStyleParams=EdgeStyleParams(font_size=18, width=2),
                          metadata=metadata))

    theme = {"ThemeParams": ThemeParams(**diagram["ThemeParams"])}
    overview_id = view_id("overview")
    detail_ids = [view_id(f"detail-{i}") for i in range(1, len(sections) + 1)]
    overview = Diagram(display, links, id=overview_id, title="Overview", metadata={
        "publicationDetails": [
            {"node": section_id, "page": page_id}
            for (section_id, _), page_id in zip(sections, detail_ids)
        ],
    }, **theme)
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
                node = {**node, "NodeParams": {**params, "x": x, "y": y, "parent": None}}
            detail_nodes.append(node)

        origin_x, origin_y = dx, dy
        if wrapper is not None:
            origin_x += wrapper["NodeParams"]["x"]
            origin_y += wrapper["NodeParams"]["y"]
        detail_edges = []
        for edge in internal:
            params = edge["EdgeParams"]
            if params["waypoints"]:
                points = [[x - origin_x if origin_x else x, y - origin_y if origin_y else y]
                          for x, y in params["waypoints"]]
                edge = {**edge, "EdgeParams": {**params, "waypoints": points}}
            detail_edges.append(edge)
        pages.append(Diagram(detail_nodes, detail_edges, id=detail_ids[idx-1], title=title,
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
