"""Convert bounded visual proposals into native DiagramEngine records."""
from __future__ import annotations

import hashlib
import json
import math
import re
from copy import deepcopy

from . import Diagram, Node, Edge, Open, _kernel, _PORT_ID_PATTERN
from .params import (
    EdgeParams, EdgeStyleParams, LayoutParams, NodeContentParams, NodeParams, NodeStyleParams, Port, ThemeParams,
)


def _object(properties, required=()):
    return {"type": "object", "properties": properties, "required": list(required), "additionalProperties": False}


def _array(items, maximum, minimum=0):
    return {"type": "array", "items": items, "minItems": minimum, "maxItems": maximum}


def _number(minimum, maximum):
    return {"type": "number", "minimum": minimum, "maximum": maximum}


def _text(maximum, minimum=0):
    return {"type": "string", "minLength": minimum, "maxLength": maximum}


def _choices(*values):
    return {"type": "string", "enum": list(values)}


_IDENTITY = {"anyOf": [
    {"type": "string", "pattern": "^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$"},
    {"type": "integer", "minimum": -9007199254740991, "maximum": 9007199254740991},
]}
_COORDINATE = _number(-1_000_000, 1_000_000)
_COLOR = {"type": "string", "pattern": "^#[0-9A-Fa-f]{6}$"}
_NOTE = {**_text(600, 1), "description": "A nonblank note of at most 600 UTF-16 code units."}
_SIDE = _choices("left", "right", "top", "bottom")
_ANCHOR = _object({"side": _SIDE, "offset": _number(0, 1)}, ("side", "offset"))
_PORT_NAME = {"type": "string", "pattern": f"^{_PORT_ID_PATTERN}$"}
_NAMED_PORT = _object({
    "id": _PORT_NAME, "side": _SIDE, "offset": _number(0, 1),
    "label": _text(160), "direction": _choices("input", "output", "both"),
    "value_type": _text(160), "max_connections": {"type": "integer", "minimum": 0, "maximum": 10000},
}, ("id", "side", "offset"))
_CONTENT = _object({
    "kind": _choices("uml-class", "uml-component", "erd-entity", "service"),
    "details": _text(2000), "footer": _text(1000), "stereotype": _text(160),
}, ("kind",))
_NODE = _object({
    "id": _IDENTITY, "label": _text(2000), "x": _COORDINATE, "y": _COORDINATE,
    "width": _number(36, 4000), "height": _number(30, 4000),
    "shape": _choices("rectangle", "roundrect", "ellipse", "diamond", "document", "database",
                      "terminator", "input-output", "subprocess", "internal-storage",
                      "preparation", "off-page", "cloud", "manual-input", "manual-operation",
                      "note", "group", "polygon"),
    "vertices": _array(_array(_number(0, 1), 2, 2), 64, 3),
    "content": _CONTENT, "ports": _array(_NAMED_PORT, 64),
    "parent": {"anyOf": [*_IDENTITY["anyOf"], {"type": "null"}]},
    "fill": _COLOR, "text_color": _COLOR, "border_color": _COLOR, "font_size": _number(6, 100),
    "border_width": _number(0, 20), "radius": _number(0, 200), "uncertainty": _NOTE,
}, ("id", "label", "x", "y", "width", "height"))
_CONNECTION = _object({
    "id": _IDENTITY, "source": _IDENTITY, "target": _IDENTITY, "label": _text(2000),
    "direction": _choices("directed", "undirected", "bidirectional"),
    "routing": _choices("curve", "straight", "orthogonal"),
    "arrowhead": _choices("triangle", "arrow", "circle", "none"), "arrow_size": _number(3, 30), "color": _COLOR,
    "dash": _choices("solid", "dashed", "dotted"),
    "width": _number(0.5, 15), "waypoints": _array(_array(_COORDINATE, 2, 2), 64),
    "source_anchor": _ANCHOR, "target_anchor": _ANCHOR,
    "source_port": _PORT_NAME, "target_port": _PORT_NAME, "uncertainty": _NOTE,
    "caption_uncertainty": _NOTE,
}, ("id", "source", "target", "direction"))
_PROPOSAL = _object({
    "title": _text(240, 1), "background": _COLOR,
    "nodes": _array(_NODE, 500, 1), "connections": _array(_CONNECTION, 1000),
}, ("title", "nodes", "connections"))


def proposal_schema() -> dict:
    """Return the provider-facing JSON Schema for structured visual interpretation."""
    return deepcopy(_PROPOSAL)


_TYPES = {
    "object": (dict,), "array": (list,), "string": (str,), "number": (float, int),
    "integer": (int, float), "null": (type(None),),
}


def _refuse(path, problem):
    raise ValueError(f"DIAGRAMENGINE: reconstruction {path}: {problem}")


def _check(value, schema, path):
    """Check the keywords used by proposal_schema without a provider dependency."""
    if "anyOf" in schema:
        for alternative in schema["anyOf"]:
            try:
                _check(value, alternative, path)
                return
            except ValueError:
                pass
        _refuse(path, "expected a safe integer or portable string identity, or null where allowed")

    kind = schema["type"]
    if type(value) not in _TYPES[kind]:
        _refuse(path, f"expected {kind}")
    if kind == "object":
        if set(value) - schema["properties"].keys():
            _refuse(path, "unknown fields")
        if set(schema["required"]) - value.keys():
            _refuse(path, "missing required fields")
        for key, item in value.items():
            _check(item, schema["properties"][key], f"{path}.{key}")
    elif kind == "array":
        if not schema["minItems"] <= len(value) <= schema["maxItems"]:
            _refuse(path, "array length outside supported bounds")
        for index, item in enumerate(value):
            _check(item, schema["items"], f"{path}[{index}]")
    elif kind == "string":
        if not schema.get("minLength", 0) <= len(value) <= schema.get("maxLength", 2000):
            _refuse(path, "text length outside supported bounds")
        if not value.strip() and schema.get("minLength", 0):
            _refuse(path, "text cannot be blank")
        if "\x00" in value or any(0xD800 <= ord(char) <= 0xDFFF for char in value):
            _refuse(path, "text must be portable Unicode")
        if schema is _NOTE and len(value.encode("utf-16-le")) > 1200:
            _refuse(path, "note must fit the Studio review limit of 600 UTF-16 code units")
        if ("enum" in schema and value not in schema["enum"] or
                "pattern" in schema and not re.fullmatch(schema["pattern"], value)):
            _refuse(path, "unsupported text value")
    elif kind in ("number", "integer"):
        if not schema["minimum"] <= value <= schema["maximum"]:
            _refuse(path, "expected a finite number inside supported bounds")
        if kind == "integer" and value != int(value):
            _refuse(path, "expected a whole number")


def _luminance(hex_color):
    channels = [int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    linear = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]
    return sum(c * coefficient for c, coefficient in zip(linear, (0.2126, 0.7152, 0.0722)))


def _metadata(record):
    note = record.get("uncertainty")
    if not note and (caption := record.get("caption_uncertainty")):
        return {"reconstructionUncertainty": caption, "reconstructionReviewScope": "caption"}
    return {"reconstructionUncertainty": note} if note else {}


def _confirmed_route(edge):
    review = edge["metadata"]
    return not review or review.get("reconstructionReviewScope") == "caption"


def _port(node_ports, inferred, name, anchor, path):
    if name is not None:
        if anchor is not None:
            _refuse(path, "supply a named port or a positional anchor for this endpoint")
        if name not in node_ports:
            _refuse(path, "must identify a declared port on this endpoint")
        return name
    if anchor is None:
        return None
    key = (anchor["side"], anchor["offset"])
    if key not in inferred:
        if any((port.side, port.offset) == key for port in node_ports.values()):
            _refuse(path, "a declared port occupies this anchor; identify it by name")
        ordinal = len(inferred) + 1
        while f"reference-port-{ordinal}" in node_ports:
            ordinal += 1
        port_id = f"reference-port-{ordinal}"
        node_ports[port_id] = Port(port_id, side=key[0], offset=key[1])
        inferred[key] = port_id
    return inferred[key]


def _converted_edges(records, ports, redesign):
    inferred = {identity: {} for identity in ports}
    edges = []
    for index, item in enumerate(records):
        source, target = item["source"], item["target"]
        if source not in ports or target not in ports:
            _refuse(f"connections[{index}]", "both endpoints must identify supplied nodes")
        direction = item["direction"]
        if "caption_uncertainty" in item and (not item.get("label") or "uncertainty" in item):
            _refuse(f"connections[{index}].caption_uncertainty", "requires a supplied caption and no general uncertainty")
        arrowhead = item.get("arrowhead", "none" if direction == "undirected" else "triangle")
        if direction == "undirected" and arrowhead != "none":
            _refuse(f"connections[{index}].arrowhead", "an undirected connection cannot have an arrowhead")
        edges.append(Edge(
            item["id"], source, target, item.get("label", ""),
            EdgeParams=EdgeParams(
                direction=direction, arrowhead=arrowhead,
                routing="orthogonal" if redesign else item.get("routing", "straight"),
                waypoints=() if redesign else item.get("waypoints", ()),
                source_port=_port(ports[source], inferred[source], item.get("source_port"),
                                  item.get("source_anchor"), f"connections[{index}].source_port"),
                target_port=_port(ports[target], inferred[target], item.get("target_port"),
                                  item.get("target_anchor"), f"connections[{index}].target_port"),
                **({"arrow_size": item["arrow_size"]} if "arrow_size" in item else {}),
            ),
            EdgeStyleParams=EdgeStyleParams(color=item.get("color"), width=item.get("width", 2),
                                           dash=item.get("dash", "solid"),
                                           font_size=16 if redesign and item.get("label") else 12),
            metadata=_metadata(item),
        ))
    return edges


def _converted_nodes(records, positions, ports, redesign):
    nodes = []
    for index, item in enumerate(records):
        parent = item.get("parent")
        if parent is not None and parent not in positions:
            _refuse(f"nodes[{index}].parent", "must identify a supplied group")
        ox, oy = positions.get(parent, (0, 0))
        width, height = item["width"], item["height"]
        shape = item.get("shape", "roundrect")
        if (shape == "polygon") != ("vertices" in item):
            _refuse(f"nodes[{index}].vertices", "supply normalized vertices for polygon nodes only")
        if "radius" in item and shape != "roundrect":
            _refuse(f"nodes[{index}].radius", "supply a corner radius for rounded rectangles only")
        if "content" in item and shape in ("group", "note"):
            _refuse(f"nodes[{index}].content", "technical content requires a regular diagram node")
        label = item["label"]
        font_size = item.get("font_size", 14)
        fill, color = item.get("fill"), item.get("text_color")
        if redesign:
            font_size = max(15, font_size)
            if shape != "group":
                # Give multiline captions room to wrap, including narrow decision shapes.
                longest = max(len(line) for line in label.split("\n"))
                extent = min(4000, 32 + longest * font_size * (0.92 if shape == "diamond" else 0.62))
                width = max(width, min(460, extent))
                lines = sum(max(1, math.ceil((font_size * 0.62 * len(line)) / max(1, width - 32)))
                            for line in label.split("\n"))
                height = max(height, min(4000, 24 + lines * font_size * 1.4))
            if fill is not None:
                background = _luminance(fill)
                if color is not None:
                    foreground = _luminance(color)
                    contrast = (max(background, foreground) + 0.05) / (min(background, foreground) + 0.05)
                else:
                    contrast = 0
                if contrast < 4.5:
                    color = "#000000" if background >= 0.179 else "#ffffff"
        nodes.append(Node(
            item["id"], label,
            NodeParams=NodeParams(x=item["x"] - ox, y=item["y"] - oy, width=width, height=height,
                                  shape=shape, parent=parent, vertices=item.get("vertices", ())),
            NodeContentParams=NodeContentParams(**item["content"]) if "content" in item else None,
            NodeStyleParams=NodeStyleParams(fill=fill, color=color, border_color=item.get("border_color"),
                                            font_size=font_size, border_width=item.get("border_width", 1.5),
                                            shadow=False, **({"radius": item["radius"]} if "radius" in item else {})),
            ports=ports[item["id"]].values(), metadata=_metadata(item),
        ))
    return nodes


def _redesign_anchors(document, declared, feedback):
    """Face separated sibling endpoints after explicit reflow of inferred ports."""
    nodes = {node["id"]: node for node in document["nodes"]}
    by_port = {node["id"]: {port["id"]: port for port in node["ports"]} for node in document["nodes"]}

    def facing(source, target):
        if source["parent"] != target["parent"]:
            return None
        sx, sy, sw, sh = (source[field] for field in ("x", "y", "width", "height"))
        tx, ty, tw, th = (target[field] for field in ("x", "y", "width", "height"))
        gap, first, second = max(
            (tx - sx - sw, "right", "left"), (sx - tx - tw, "left", "right"),
            (ty - sy - sh, "bottom", "top"), (sy - ty - th, "top", "bottom"),
            key=lambda candidate: candidate[0],
        )
        return (first, second) if gap > 0 else None

    used = {identity: set(ports) for identity, ports in declared.items()}
    for edge in document["edges"]:
        source, target = edge["source"], edge["target"]
        sides = facing(nodes[source]["NodeParams"], nodes[target]["NodeParams"]) if source != target else None
        for index, role in enumerate(("source", "target")):
            endpoint = edge[role]
            key = role + "_port"
            params = edge["EdgeParams"]
            prior = by_port[endpoint].get(params[key])
            # A preview must not suggest a correction to a relationship already flagged for review.
            if (edge["id"] not in feedback and _confirmed_route(edge) and sides and prior
                    and prior["id"] not in declared[endpoint]
                    and prior["side"] != sides[index]):
                side = sides[index]
                available = by_port[endpoint]
                if any(port["side"] == side and port["offset"] == prior["offset"]
                       for port_id, port in available.items() if port_id in declared[endpoint]):
                    used[endpoint].add(prior["id"])
                    continue
                port_id = next((port["id"] for port in available.values()
                                if port["id"] not in declared[endpoint]
                                and port["side"] == side and port["offset"] == prior["offset"]), None)
                if port_id is None:
                    base_id = f"reflow-{side}-{prior['id']}"
                    port_id, ordinal = base_id, 2
                    while port_id in available:
                        port_id = f"{base_id}-{ordinal}"
                        ordinal += 1
                    available[port_id] = vars(Port(port_id, side=side, offset=prior["offset"]))
                params[key] = port_id
            if params[key] is not None:
                used[endpoint].add(params[key])
    for identity, node in nodes.items():
        node["ports"] = [port for port_id, port in by_port[identity].items() if port_id in used[identity]]
    return document


def _redesign_reading_order(nodes, edges):
    # A clear reading direction in the picture should survive redesign. Short,
    # diagonal, self, and unconfirmed connections are weak layout evidence.
    centers = {node["id"]: (node["x"] + node["width"] / 2, node["y"] + node["height"] / 2)
               for node in nodes}
    votes = dict.fromkeys(("LR", "RL", "TB", "BT"), 0)
    confirmed = [edge for edge in edges if _confirmed_route(edge)]
    for edge in confirmed:
        if edge["EdgeParams"]["direction"] != "directed":
            continue
        if edge["source"] not in centers or edge["target"] not in centers:
            continue
        sx, sy = centers[edge["source"]]
        tx, ty = centers[edge["target"]]
        dx, dy = tx - sx, ty - sy
        if abs(dx) >= max(24, abs(dy) * 1.4):
            votes["LR" if dx > 0 else "RL"] += 1
        elif abs(dy) >= max(24, abs(dx) * 1.4):
            votes["TB" if dy > 0 else "BT"] += 1
    first, second, *_ = sorted(votes, key=votes.get, reverse=True)
    if votes[first] < max(3, 2 * votes[second]):
        return "LR", confirmed

    # Exclude an observed feedback edge from rank assignment only when
    # the retained forward graph itself already connects its target to source.
    # Every original edge remains in the native diagram and is routed later.
    axis = 0 if first in ("LR", "RL") else 1
    sign = 1 if first in ("LR", "TB") else -1
    backward, next_nodes = [], {}
    for edge in confirmed:
        source, target = edge["source"], edge["target"]
        if edge["EdgeParams"]["direction"] != "directed" or source not in centers or target not in centers:
            continue
        if sign * (centers[target][axis] - centers[source][axis]) < -24:
            backward.append(edge)
        else:
            next_nodes.setdefault(source, []).append(target)

    def feedback(source, target):
        pending = [target]
        seen = {target}
        for node in pending:
            for successor in next_nodes.get(node, ()):
                if successor == source:
                    return True
                if successor not in seen:
                    seen.add(successor)
                    pending.append(successor)
        return False

    cyclic = {edge["id"] for edge in backward if feedback(edge["source"], edge["target"])}
    return first, [edge for edge in confirmed if edge["id"] not in cyclic]


def reconstruct(proposal: dict, mode: str = "faithful", *, node: str = "node") -> dict:
    """Create editable native shapes and attached connectors from a visual proposal.

    Proposal positions and connector waypoints use absolute image coordinates.
    Redesign uses the native ELK layout solver and drops pictured waypoints.
    A clear reading direction informs ranking while observed feedback retains
    connectivity without pulling the opening steps out of order.
    Interpretation notes persist in both modes. Neither mode asserts inferred
    semantics beyond the supplied visual relationship.
    """
    if mode not in ("faithful", "redesign"):
        _refuse("mode", "expected faithful or redesign")
    _check(proposal, _PROPOSAL, "proposal")
    redesign = mode == "redesign"
    records = proposal["nodes"]
    positions = {item["id"]: (item["x"], item["y"]) for item in records}
    ports = {}
    for index, item in enumerate(records):
        definitions = item.get("ports", ())
        named = {port["id"]: Port(**port) for port in definitions}
        if len(named) != len(definitions):
            _refuse(f"nodes[{index}].ports", "duplicate port identity")
        ports[item["id"]] = named
    declared = {identity: set(named) for identity, named in ports.items()}
    edges = _converted_edges(proposal["connections"], ports, redesign)
    nodes = _converted_nodes(records, positions, ports, redesign)
    background = proposal.get("background")
    theme = "ink" if background is not None and _luminance(background) < 0.18 else "paper"
    if redesign and theme == "paper":
        theme = "executive"
    direction, rank_edges = _redesign_reading_order(records, edges) if redesign else ("LR", ())
    layout = LayoutParams(algorithm="elk-layered", direction=direction, gap=48,
                          rank_gap=52 if direction in ("TB", "BT") else 90, snap=False)
    proposal_hash = hashlib.sha256(json.dumps(proposal, sort_keys=True, ensure_ascii=True,
                                             separators=(",", ":")).encode("ascii")).hexdigest()
    result = Diagram(
        nodes, edges, title=proposal["title"], id=f"reference-{mode}-{proposal_hash[:32]}",
        ThemeParams=ThemeParams(mode=theme, background=None if redesign else background),
        LayoutParams=layout, metadata={"reconstruction": {"mode": mode, "proposal_sha256": proposal_hash}},
    )
    if not redesign:
        return result

    # A visual guess must not set the rank of confirmed nodes in the redesigned layout.
    arranged = _kernel({
        "operation": "arrange",
        "document": {**result, "edges": rank_edges},
        "fit_labels": [item["id"] for item in records if item.get("content")],
    }, node=node, timeout=20)
    arranged_edges = {edge["id"]: edge for edge in arranged["edges"]}
    arranged["edges"] = [arranged_edges.get(edge["id"], edge) for edge in result["edges"]]
    ranked = {edge["id"] for edge in rank_edges}
    feedback = {edge["id"] for edge in edges if _confirmed_route(edge) and edge["id"] not in ranked}
    return Open(_redesign_anchors(arranged, declared, feedback))
