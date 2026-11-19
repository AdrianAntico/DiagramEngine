"""Optional EpistemicIntelligence projection for unresolved observed image strokes."""

from datetime import datetime
from importlib import import_module


def project_image_evidence(observations, as_of):
    """Record distinct candidate interpretations without changing the native proposal."""
    try:
        timestamp = datetime.fromisoformat(as_of.removesuffix("Z") + ("+00:00" if as_of.endswith("Z") else ""))
    except (AttributeError, ValueError) as error:
        raise ValueError("Specify an ISO date-time with a UTC offset for the evidence cut") from error
    if timestamp.utcoffset() is None:
        raise ValueError("Specify an ISO date-time with a UTC offset for the evidence cut")
    report = {"schema_version": "diagramengine_image_epistemic_v1", "as_of": timestamp.isoformat(),
              "owner": "EpistemicIntelligence", "episodes": []}
    try:
        owner = import_module("epistemicintelligence")
    except ModuleNotFoundError as error:
        if error.name != "epistemicintelligence":
            raise
        return {**report, "status": "owner_unavailable"}
    reference = observations["reference"]
    report["version"] = getattr(owner, "__version__", None)
    for stroke in observations["strokes"]:
        if stroke["proposal_connection"] is not None or any(end["arrowhead"] for end in stroke["ends"]):
            continue
        # Each method sees only the observed stroke and its declared availability.
        # A compatible route, an undirected mark, or an incidental line remain live alternatives.
        identity = f"{reference['sha256']}:{stroke['id']}"
        witness = owner.evidence(identity, "observations_data", available_from=report["as_of"],
                                 revision=reference["sha256"], payload={
                                     "image_reference": reference, "stroke": stroke,
                                     "rectification": observations.get("rectification"),
                                 })
        if owner.is_failure(witness):
            return {**report, "status": "owner_refused", "failure": witness}
        first, second = (end["region"] for end in stroke["ends"])
        alternatives = [
            {"interpretation": "directed", "source": first, "target": second},
            {"interpretation": "directed", "source": second, "target": first},
            {"interpretation": "undirected", "regions": [first, second]},
            {"interpretation": "bidirectional", "regions": [first, second]},
            {"interpretation": "incidental_stroke", "regions": [first, second]},
        ]
        try:
            hypotheses = [
                owner.hypothesis(f"candidate-{index}", candidate, "UNRESOLVED", prior_belief=None,
                                 source=identity, disposition_reason="No arrowhead was observed on the shaft.")
                for index, candidate in enumerate(alternatives, 1)
            ]
        except TypeError:
            return {**report, "status": "unquantified_hypothesis_unavailable"}
        if any(owner.is_failure(row) for row in hypotheses):
            return {**report, "status": "owner_refused",
                    "failure": next(row for row in hypotheses if owner.is_failure(row))}
        if any(row.get("belief_status") != "unquantified" or row.get("prior_belief") is not None or
               row.get("posterior_belief") is not None for row in hypotheses):
            return {**report, "status": "unquantified_hypothesis_unavailable"}
        result = owner.episode("Interpret a stroke without an observed arrowhead", report["as_of"], [witness],
                               hypotheses, episode_id=f"image-stroke:{identity}",
                               open_questions=["Do the original image or its author establish a relationship and direction?"])
        if owner.is_failure(result):
            return {**report, "status": "owner_refused", "failure": result}
        report["episodes"].append(result)
    return {**report, "status": "reviewed" if report["episodes"] else "no_unresolved_strokes"}
