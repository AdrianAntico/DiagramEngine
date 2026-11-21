"""Compare a reconstruction candidate with bounded raster observations."""

from collections import Counter, defaultdict
from copy import deepcopy

from . import _key
from .raster_reconstruction import observe_image
from .reconstruction import _CONTENT, _COORDINATE, _IDENTITY, _check, reconstruct


def _identity(value):
    try:
        _check(value, _IDENTITY, "identity")
        return _key(value)
    except ValueError:
        return None


def _candidate_bounds(node):
    if not isinstance(node, dict):
        return None
    bounds = tuple(node.get(field) for field in ("x", "y", "width", "height"))
    try:
        for value in bounds:
            _check(value, _COORDINATE, "coordinate")
    except ValueError:
        return None
    return bounds if bounds[2] > 0 and bounds[3] > 0 else None


def _overlap_fraction(a, b):
    x, y, width, height = a
    px, py, pw, ph = b
    overlap = max(0, min(x + width, px + pw) - max(x, px)) * max(0, min(y + height, py + ph) - max(y, py))
    return overlap / (width * height + pw * ph - overlap)


def _objects(candidate, section, limit):
    rows = candidate.get(section, []) if isinstance(candidate, dict) else []
    # The existing native validator reports malformed or over-limit sections.
    return rows if isinstance(rows, list) and len(rows) <= limit else []


def _compare_record_text(candidate, region, path, finding):
    content = candidate.get("content")
    if not isinstance(content, dict) or content.get("kind") not in _CONTENT["properties"]["kind"]["enum"]:
        return False
    record = region.get("record_text")
    if record is None:
        return False
    evidence = [region["id"]]
    bands = record["bands"]
    if len(bands) != 3:
        finding(path + "/content", "unsupported_observed_compartment_count", evidence)
        return False
    if record["unresolved_word_indices"]:
        finding(path + "/content", "record_ocr_crosses_observed_boundary", evidence)
    fields = [("label", candidate.get("label", "")),
              ("content/details", content.get("details", "")),
              ("content/footer", content.get("footer", ""))]
    if any(row.get("status") == "unresolved" for row in record.get("crop_rows", ())):
        finding(path + "/content", "record_has_unresolved_crop_rows", evidence)
    for (field, value), band in zip(fields, bands):
        observed = band.get("draft_text", band["text"])
        if observed and observed != value:
            finding(path + "/" + field, "compartment_text_differs_from_local_ocr", evidence)
        elif not observed and value:
            finding(path + "/" + field, "compartment_text_not_verified_by_local_ocr", evidence)
    if content.get("stereotype"):
        finding(path + "/content/stereotype", "compartment_text_not_verified_by_local_ocr", evidence)
    return True


def _match_regions(nodes, observations, proposal, finding):
    matched = []
    identity_counts = Counter(_identity(node.get("id")) for node in nodes if isinstance(node, dict))
    reference = observations.get("rectification", observations["reference"])
    regions = {region["id"]: region for region in observations["regions"]}
    observed_nodes = {node["id"]: node for node in proposal["nodes"]}
    for index, node in enumerate(nodes):
        path = f"/nodes/{index}"
        box = _candidate_bounds(node)
        if box is None:
            finding(path, "invalid_bounds")
            continue
        x, y, width, height = box
        if x < 0 or y < 0 or x + width > reference["width"] or y + height > reference["height"]:
            finding(path, "bounds_outside_image")
            continue
        hits = [region["id"] for region in observations["regions"]
                if _overlap_fraction(box, region["bounds"]) >= 0.5]
        if len(hits) != 1:
            finding(path, "ambiguous_region" if hits else "no_region_match", hits)
            continue
        identity = _identity(node.get("id"))
        if identity is None or identity_counts[identity] != 1:
            finding(path, "invalid_or_duplicate_identity", hits)
            continue
        matched.append((path, identity, hits[0], node))
    region_counts = Counter(region for _, _, region, _ in matched)
    identities = {}
    for path, identity, region, candidate in matched:
        if region_counts[region] != 1:
            finding(path, "region_claimed_multiple_times", [region])
            continue
        identities[identity] = region
        finding(path, "region_match", [region])
        observed = observed_nodes[region]
        if not _compare_record_text(candidate, regions[region], path, finding):
            if observed["label"] and observed["label"] != candidate.get("label"):
                finding(path + "/label", "label_differs_from_local_ocr", [region])
            elif (not observed["label"] and candidate.get("label") and
                  observations.get("analysis", {}).get("transform") == "local_paper_illumination"):
                finding(path + "/label", "label_not_verified_by_local_ocr", [region])
        if observed["shape"] == "ellipse" and candidate.get("shape", "rectangle") != "ellipse":
            finding(path + "/shape", "shape_differs_from_observed_oval", [region])
    mapped = set(identities.values())
    for region in observed_nodes:
        if region not in mapped:
            finding(None, "observed_region_unmatched", [region])
    return identities


def _compare_relationships(connections, observations, proposal, identities, finding):
    strokes = defaultdict(list)
    for stroke in observations["strokes"]:
        pair = frozenset(end["region"] for end in stroke["ends"])
        strokes[pair].append(stroke)
    directed = {edge["id"]: edge for edge in proposal["connections"]}
    claims = defaultdict(list)
    for index, edge in enumerate(connections):
        path = f"/connections/{index}"
        if not isinstance(edge, dict):
            finding(path, "invalid_connection")
            continue
        source, target = (identities.get(_identity(edge.get(role))) for role in ("source", "target"))
        if not source or not target:
            finding(path, "endpoint_evidence_unresolved", [region for region in (source, target) if region])
            continue
        between = strokes[frozenset((source, target))]
        if not between:
            finding(path, "no_supported_stroke_observed", [source, target])
            continue
        pairs = [(stroke, directed[stroke["proposal_connection"]])
                 for stroke in between if stroke["proposal_connection"] is not None]
        if not pairs:
            finding(path, "stroke_direction_unresolved", [stroke["id"] for stroke in between])
            continue
        direction = edge.get("direction")
        peers = [(stroke, peer) for stroke, peer in pairs if direction == peer["direction"] and
                 (direction == "bidirectional" or (source, target) == (peer["source"], peer["target"]))]
        if len(peers) == 1:
            stroke, peer = peers[0]
            claims[peer["id"]].append((path, stroke["id"]))
        else:
            finding(path, "relationship_match_ambiguous" if peers else "relationship_differs_from_observation",
                    [stroke["id"] for stroke, _ in (peers or pairs)])
    for paths in claims.values():
        for path, stroke_id in paths:
            finding(path, "observed_relationship_matches" if len(paths) == 1 else "stroke_claimed_multiple_times",
                    [stroke_id])
    for stroke in observations["strokes"]:
        connection = stroke["proposal_connection"]
        if connection is not None and not claims[connection]:
            finding(None, "observed_arrow_unmatched", [stroke["id"]])


def review_image(image_bytes, candidate, *, rectification=None, normalize_lighting=False):
    """Retain candidate and observations separately and prepare a raster-grounded proposal.

    Matching evaluates bounding footprints, observed ovals, and supported visible relationships.
    An absent observation leaves the candidate claim unresolved. Neither a match
    nor an OCR result is a general certificate of diagram correctness.
    """
    observations, proposal = observe_image(image_bytes, rectification=rectification, normalize_lighting=normalize_lighting)
    findings = []

    def finding(path, code, evidence=()):
        findings.append({"path": path, "code": code, "evidence": list(evidence)})

    try:
        reconstruct(candidate)
        validation = {"status": "valid"}
    except ValueError as error:
        validation = {"status": "refused", "detail": str(error)}
    identities = _match_regions(_objects(candidate, "nodes", 500), observations, proposal, finding)
    _compare_relationships(_objects(candidate, "connections", 1000), observations, proposal, identities, finding)
    return {
        "schema_version": 1, "observations": observations,
        "candidate": deepcopy(candidate), "candidate_native_validation": validation,
        "findings": findings, "grounded_proposal": proposal,
    }
