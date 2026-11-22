"""Apply one evidence-backed structural candidate to a native diagram."""

from json import dumps
from math import copysign, isfinite

from . import Open, _id, _key


_PLAN = {
    "add_nodes", "replace_nodes", "reparent", "remove_nodes", "reattach",
    "add_edges", "remove_edges", "protected_nodes", "protected_edges",
}
_ENDPOINT_FIELDS = {"source", "target", "source_port", "target_port", "direction"}


def _keys(ids):
    keys = set()
    for identity in ids:
        _id(identity)
        key = _key(identity)
        if key in keys:
            raise ValueError("Repeated identity in structural correction")
        keys.add(key)
    return keys


def _records(records):
    if any(type(record) is not dict or "id" not in record for record in records):
        raise ValueError("A structural correction requires identified native records")
    _keys(record["id"] for record in records)
    return {_key(record["id"]): record for record in records}


def _same_record(first, second):
    # Native JSON distinguishes the sign of zero in coordinates and metadata.
    return dumps(first, sort_keys=True, allow_nan=False) == dumps(second, sort_keys=True, allow_nan=False)


def _same_position(first, second):
    return all(a == b and (a != 0 or copysign(1, a) == copysign(1, b))
               for a, b in zip(first, second))


def _coordinate_pair(record):
    geometry = record["NodeParams"]
    point = geometry["x"], geometry["y"]
    if not all(type(value) in (int, float) and isfinite(value) for value in point):
        raise ValueError("Structural corrections require finite resolved coordinates")
    return point


def _parent_key(record):
    parent = record["NodeParams"]["parent"]
    if parent is None:
        return None
    _id(parent)
    return _key(parent)


def _world_positions(nodes, fixed=None):
    """Resolve parent-relative origins with cycle detection and memoization."""
    world = {}
    for key in nodes:
        pending, seen = [], set()
        current = key
        while current is not None and current not in world:
            if current in seen:
                raise ValueError("Structural correction would introduce a container cycle")
            seen.add(current)
            pending.append(current)
            parent = _parent_key(nodes[current])
            if parent is not None and (parent not in nodes or nodes[parent]["NodeParams"]["shape"] != "group"):
                raise ValueError("A child requires an explicitly retained or substituted group")
            current = parent
        for candidate in reversed(pending):
            parent = _parent_key(nodes[candidate])
            if fixed is not None and candidate in fixed:
                point = fixed[candidate]
            else:
                point = _coordinate_pair(nodes[candidate])
                if parent is not None:
                    point = tuple(origin + offset for origin, offset in zip(world[parent], point))
            world[candidate] = point
    return world


def _reparenting(reparent, existing):
    parents = {}
    for instruction in reparent:
        if not isinstance(instruction, (list, tuple)) or len(instruction) != 2:
            raise ValueError("Reparenting requires a node and its new parent")
        identity, parent = instruction
        _id(identity)
        if parent is not None:
            _id(parent)
        key = _key(identity)
        if key not in existing or key in parents:
            raise ValueError("Reparenting requires a distinct retained node")
        parents[key] = parent
    return parents


def _prepare_nodes(original, action):
    removed = _keys(action["remove_nodes"])
    protected = _keys(action["protected_nodes"])
    added = _records(action["add_nodes"])
    changed = _records(action["replace_nodes"])
    if not removed <= original.keys() or not protected <= original.keys() or not changed.keys() <= original.keys():
        raise ValueError("Structural node changes require existing identities")
    if removed & (protected | changed.keys()) or original.keys() & added.keys():
        raise ValueError("Structural node changes conflict or touch a protected removal")
    nodes = {key: changed.get(key, node) for key, node in original.items() if key not in removed}
    moves = _reparenting(action["reparent"], nodes)
    for key, node in changed.items():
        before, after = original[key], node
        if not _same_record(before["id"], after["id"]) or _parent_key(before) != _parent_key(after):
            raise ValueError("A structural node replacement preserves identity and uses explicit reparenting")
        old_ports = {port["id"]: port for port in before["ports"]}
        current_ports = {port["id"]: port for port in after["ports"]}
        if any(not _same_record(port, current_ports.get(ident)) for ident, port in old_ports.items()):
            raise ValueError("A structural node replacement must retain existing named ports")
        if key in protected and not _same_record(before, after):
            raise ValueError("Structural correction would change a protected node")
        if key in moves and not _same_position(_coordinate_pair(before), _coordinate_pair(after)):
            raise ValueError("Reparenting and moving a node must be separate corrections")
    nodes.update(added)
    for key, parent in moves.items():
        node = nodes[key]
        nodes[key] = {**node, "NodeParams": {**node["NodeParams"], "parent": parent}}
    return nodes, added, changed, moves


def _preserve_world(original, nodes, changed, moves):
    before = _world_positions(original)
    intended = _world_positions(nodes, {key: before[key] for key in moves})
    for key in moves:
        node = nodes[key]
        geometry = node["NodeParams"]
        parent = _parent_key(node)
        if parent == _parent_key(original[key]) and (
            parent is None or _same_position(intended[parent], before[parent])
        ):
            continue
        x, y = before[key] if parent is None else (
            point - origin for point, origin in zip(before[key], intended[parent])
        )
        nodes[key] = {**node, "NodeParams": {**geometry, "x": x, "y": y}}
    actual = _world_positions(nodes)
    for key in original.keys() & nodes.keys():
        if key in changed and key not in moves and not _same_position(
            _coordinate_pair(original[key]), _coordinate_pair(changed[key])
        ):
            continue
        if not _same_position(before[key], actual[key]):
            raise ValueError("Structural correction would displace a retained node")


def _node_order(nodes, added):
    # Keep the relative order of existing nodes. Insert new group ancestors
    # before the first affected descendant, even with multiple new levels.
    emitted = set()
    for key in nodes:
        new_ancestors = []
        parent = _parent_key(nodes[key])
        while parent is not None and parent not in emitted:
            if parent in added:
                new_ancestors.append(parent)
            parent = _parent_key(nodes[parent])
        for ancestor in reversed(new_ancestors):
            emitted.add(ancestor)
            yield nodes[ancestor]
        if key not in emitted:
            emitted.add(key)
            yield nodes[key]


def _prepare_edges(document, action, nodes):
    original = {_key(edge["id"]): edge for edge in document["edges"]}
    removed = _keys(action["remove_edges"])
    protected = _keys(action["protected_edges"])
    added = _records(action["add_edges"])
    reattached = _records(action["reattach"])
    if not (removed | protected | reattached.keys()) <= original.keys():
        raise ValueError("Structural edge changes require existing identities")
    if removed & (protected | reattached.keys()) or original.keys() & added.keys():
        raise ValueError("Structural edge changes conflict or touch a protected removal")
    edges = {key: edge for key, edge in original.items() if key not in removed}
    for key, instruction in reattached.items():
        if set(instruction) - (_ENDPOINT_FIELDS | {"id"}) or len(instruction) == 1:
            raise ValueError("Specify only changed endpoints, ports or direction for reattachment")
        edge = edges[key]
        geometry = edge["EdgeParams"]
        endpoints = {role: instruction.get(role, edge[role]) for role in ("source", "target")}
        for role, identity in endpoints.items():
            _id(identity)
            port = role + "_port"
            if (_key(edge[role]) != _key(identity) and geometry[port] is not None
                    and instruction.get(port) is None):
                raise ValueError("Moving a named endpoint requires an explicit replacement port")
        attachment = {field: instruction[field] for field in ("source_port", "target_port", "direction")
                      if field in instruction}
        candidate = {**edge, **endpoints, "EdgeParams": {**geometry, **attachment}}
        if key in protected and not _same_record(edge, candidate):
            raise ValueError("Structural correction would change a protected relationship")
        edges[key] = candidate
    edges.update(added)
    for edge in edges.values():
        if any(_key(edge[role]) not in nodes for role in ("source", "target")):
            raise ValueError("An incident relationship requires explicit migration or removal")
    return list(edges.values())


def apply_structure(document, action):
    """Stage an explicit structural correction and return a detached native value.

    Added and replacement objects are ordinary native records. Existing nodes
    change parents only through reparent pairs, which preserve world positions.
    A split adds a fragment and explicitly moves its attachments. A merge
    retains one native identity and explicitly retires the other records.
    Protection and evidence selection belong to the candidate planner. No
    dependent object is inferred, retired, or cascaded by this transaction.
    """
    if type(action) is not dict or action.keys() - _PLAN:
        raise ValueError("Use an explicit structural correction plan")
    if any(not isinstance(records, (list, tuple)) for records in action.values()):
        raise ValueError("Structural correction operations require lists of changes")
    action = {key: action.get(key, ()) for key in _PLAN}
    original = {_key(node["id"]): node for node in document["nodes"]}
    nodes, added, changed, moves = _prepare_nodes(original, action)
    _preserve_world(original, nodes, changed, moves)
    edges = _prepare_edges(document, action, nodes)
    return Open({**document, "nodes": list(_node_order(nodes, added)), "edges": edges})
