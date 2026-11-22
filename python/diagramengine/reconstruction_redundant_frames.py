"""Recheck a redundant spanning detector record before retiring it."""

from . import _key
from .raster_reconstruction import _raster_dependencies
from .reconstruction_segmentation import _contains, _extent, _intersects, _witness, split_render_evidence
from .reconstruction_structure_patch import _world_positions


def _transposed(bounds):
    x, y, width, height = bounds
    return y, x, height, width


def _aligned_pair(bounds, overlapping):
    if len(overlapping) != 2:
        return None
    left, right = sorted(overlapping, key=lambda region: region["bounds"][0])
    x, y, end, bottom = _extent(bounds)
    first = _extent(left["bounds"])
    second = _extent(right["bounds"])
    if max(abs(a - b) for a, b in zip(
        (x, y, bottom, end, y, bottom),
        (first[0], first[1], first[3], second[2], second[1], second[3]),
    )) > 2:
        return None
    if not 2 <= second[0] - first[2] - 1 <= 12:
        return None
    return left, right, [(first[2], first[2]), (second[0], second[0])]


def _owns_reading(identity, frame, members, words):
    return any(word["region"] == identity or
               (word["region"] is None and _intersects(frame, word["bounds"]) and
                not any(_contains(member["bounds"], word["bounds"]) for member in members))
               for word in words)


def identify_redundant_frames(rgb, observations, proposal, should_stop=lambda: False):
    """Find an ambiguous long outline whose component rails are already represented."""
    nodes = {node["id"]: node for node in proposal["nodes"]}
    regions = observations["regions"]
    endpoints = {edge[role] for edge in proposal["connections"] for role in ("source", "target")}
    contacts = {end["region"] for stroke in observations["strokes"] for end in stroke.get("ends", ())}
    protected = endpoints | contacts | {node.get("parent") for node in nodes.values()}
    np, _ = _raster_dependencies()
    results = []
    for region in regions:
        if should_stop():
            break
        identity, bounds = region["id"], region["bounds"]
        node = nodes.get(identity)
        if (node is None or node["shape"] != "rectangle" or node["label"] or node.get("content")
                or identity in protected or bounds[2] < 75):
            continue
        overlapping = [other for other in regions if other["id"] != identity
                       and _intersects(bounds, other["bounds"]) and not _contains(other["bounds"], bounds)]
        pair = _aligned_pair(bounds, overlapping)
        if pair is None:
            continue
        left, right, rails = pair
        if any(nodes[member["id"]]["shape"] != "rectangle" or
               nodes[member["id"]].get("parent") != node.get("parent") for member in (left, right)):
            continue
        if _owns_reading(identity, bounds, (left, right), observations["text"]):
            continue
        # Turn the measured horizontal pair into the same rail/gutter check
        # as stacked cards. No new model records come from this reinspection.
        if (evidence := _witness(rgb.swapaxes(0, 1), _transposed(bounds), rails, np)) is None:
            continue
        gutter = _transposed(evidence[2])
        results.append({"kind": "remove_redundant_frame", "target": identity, "bounds": list(bounds),
                        "parts": [{"id": member["id"], "bounds": list(member["bounds"])}
                                  for member in (left, right)], "gutter": list(gutter)})
    return results


def retirement_plan(document, finding, *, native_units_per_pixel=1):
    """Retire only the synthetic bound and preserve both native card records."""
    nodes = {_key(node["id"]): node for node in document["nodes"]}
    identity = finding["target"]
    target = nodes.get(_key(identity))
    if (target is None or target["label"] or target["ports"] or target["ImageParams"]["src"]
            or target["NodeContentParams"]["kind"] != "plain"):
        return None
    if (any(_key(node["NodeParams"]["parent"]) == _key(identity) for node in nodes.values()) or
            any(_key(edge[role]) == _key(identity)
                for edge in document["edges"] for role in ("source", "target"))):
        return None
    world = _world_positions(nodes)
    for observation in ({"id": identity, "bounds": finding["bounds"]}, *finding["parts"]):
        key = _key(observation["id"])
        node = nodes.get(key)
        if node is None:
            return None
        geometry = node["NodeParams"]
        extent = (*world[key], geometry["width"], geometry["height"])
        if geometry["shape"] != "rectangle" or extent != tuple(
                value * native_units_per_pixel for value in observation["bounds"]):
            return None
    return {"remove_nodes": [identity], "protected_nodes": [part["id"] for part in finding["parts"]]}


def retirement_render_evidence(finding, rendered_observations):
    """Require both source-aligned cards and reject a surviving encompassing box."""
    return split_render_evidence(finding, rendered_observations)
