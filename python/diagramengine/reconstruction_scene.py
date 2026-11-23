"""Retained source-pixel evidence and its native reconstruction hypotheses."""

from collections import defaultdict
from copy import deepcopy


_RENDER_STYLE_FIELDS = (
    "fill", "border_color", "border_width", "text_color", "font_size", "font_weight",
    "font_family", "radius", "fill_opacity",
)


def _coordinate_frame(observations):
    rectification = observations.get("rectification")
    dimensions = rectification or observations["reference"]
    return {
        "space": "rectified_pixels" if rectification else "source_pixels",
        "origin": "top_left",
        "width": dimensions["width"],
        "height": dimensions["height"],
        "native_units_per_pixel": observations.get("analysis", {}).get("native_units_per_pixel", 1),
    }


def _stroke_record(stroke):
    geometry = {key: value for key, value in stroke.items() if key != "proposal_connection"}
    return deepcopy(geometry)


def _object_hypotheses(nodes, regions, text):
    words = defaultdict(list)
    for reading in text:
        if reading["region"] is not None:
            words[reading["region"]].append(reading["id"])
    observed = {region["id"]: region for region in regions}
    return [{
        "id": node["id"],
        "observed_region": node["id"] if node["id"] in observed else None,
        "shape": node["shape"],
        "parent": node.get("parent"),
        "draft_label": node["label"],
        "text_readings": words[node["id"]],
        "draft_style": {key: node[key] for key in _RENDER_STYLE_FIELDS if key in node},
        "confidence": None,
        "uncertainty": node.get("uncertainty"),
    } for node in nodes]


def _relationship(connection, stroke):
    if connection is None:
        # Results may describe a measured shaft and plausible contacts
        # without evidence of direction or even of an intended relationship.
        return {
            "stroke": stroke, "proposal_connection": None,
            "status": "unresolved", "source": None, "target": None, "direction": None,
            "confidence": None,
        }
    return {
        "stroke": stroke, "proposal_connection": connection["id"],
        "status": "supported" if stroke is not None else "unwitnessed",
        "source": connection["source"], "target": connection["target"], "direction": connection["direction"],
        "confidence": None, "uncertainty": connection.get("uncertainty"),
    }


def build_source_scene(observations, proposal):
    """Describe source evidence once while separating its compiler interpretations."""
    regions = deepcopy(observations["regions"])
    text = [
        {**deepcopy(reading), "id": f"text-{index}", "confidence": reading.get("confidence")}
        for index, reading in enumerate(observations["text"], 1)
    ]
    strokes = [_stroke_record(stroke) for stroke in observations["strokes"]]
    connections = {edge["id"]: edge for edge in proposal["connections"]}
    relationships = [
        _relationship(connections.get(stroke.get("proposal_connection")), stroke["id"])
        for stroke in observations["strokes"]
    ]
    observed_connections = {item["proposal_connection"] for item in relationships}
    relationships.extend(_relationship(connection, None) for connection in connections.values()
                         if connection["id"] not in observed_connections)
    return {
        "schema_version": 1,
        "reference": deepcopy(observations["reference"]),
        "coordinate_frame": _coordinate_frame(observations),
        **{key: deepcopy(observations[key]) for key in ("analysis", "rectification") if key in observations},
        "observations": {"regions": regions, "text": text, "strokes": strokes},
        "objects": _object_hypotheses(proposal["nodes"], regions, text),
        "relationships": relationships,
        "ambiguities": deepcopy([*observations.get("topology_ambiguities", []),
                                 *observations.get("outline_ambiguities", [])]),
        "refinements": [],
    }


def _reinspection_record(confirmation, stroke):
    connection = confirmation["connection"]
    confirmations = confirmation["confirmations"]
    source, target = connection["source"], connection["target"]
    if (set(confirmations) != {"nearest", "lanczos"} or
            {source, target} != {end["region"] for end in confirmation["origin"]["ends"]} or
            connection["direction"] != "directed" or
            any((witness["source"], witness["target"]) != (source, target)
                for witness in confirmations.values())):
        raise ValueError("Source refinement needs agreeing directional evidence for the same stroke")
    return {
        "kind": "stroke_reinspection",
        "stroke": stroke,
        "relationship": _relationship(connection, stroke),
        "witnesses": {method: {"units_per_working_pixel": 2, **deepcopy(witness)}
                      for method, witness in confirmations.items()},
    }


def enrich_source_scene(scene, confirmations):
    """Append localized interpretations while retaining the initial observations."""
    if not confirmations:
        return scene
    strokes = {stroke["id"]: stroke for stroke in scene["observations"]["strokes"]}
    unresolved = {item["stroke"] for item in scene["relationships"] if item["status"] == "unresolved"}
    updates = {item["stroke"]: item for item in scene["refinements"]}
    new_records = []
    for confirmation in confirmations:
        origin = confirmation["origin"]
        identity = origin["id"]
        if identity not in unresolved or _stroke_record(origin) != strokes[identity]:
            raise ValueError("Source refinement needs an unchanged unresolved source stroke")
        refinement = _reinspection_record(confirmation, identity)
        previous = updates.get(identity)
        if previous is not None:
            if refinement != previous:
                raise ValueError("Source refinement conflicts with retained evidence for this stroke")
            continue
        new_records.append(refinement)
        updates[identity] = refinement
    if not new_records:
        return scene
    return {**scene, "refinements": [*scene["refinements"], *new_records]}
