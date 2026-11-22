"""File delivery for a bounded reconstruction job with optional host inference."""

from contextlib import ExitStack
import json
from pathlib import Path

from . import Code, Save
from .reconstruction_crossing_review import crossing_review_ledger


def _json(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


def _variant(diagram):
    return {"diagram": diagram, "source": Code(diagram)}


def _save_evidence(folder, result, report, final):
    for name, diagram in (("initial", result["initial"]), ("final", final)):
        Save(diagram, folder / (name + ".diagram.json"))
    for name, png in (("initial.png", result["initial_png"]), ("final.png", result["png"])):
        if png is not None:
            (folder / name).write_bytes(png)
    (folder / "description.json").write_text(
        _json({"observations": result["observations"], "proposal": result["proposal"]}), encoding="utf-8",
    )
    (folder / "source-scene.json").write_text(_json(result["source_scene"]), encoding="utf-8")
    (folder / "issue-history.json").write_text(_json(result["issue_history"]), encoding="utf-8")
    if result["reinspection"]:
        (folder / "reinspection.json").write_text(_json(result["reinspection"]), encoding="utf-8")
    (folder / "report.json").write_text(_json(report), encoding="utf-8")


def deliver_reconstruction(image_bytes, *, output, progress=None, evidence=None, cancel_file=None,
                           node="node", channel=None, max_trials=6, max_seconds=20,
                           rectification=None, normalize_lighting=False,
                           ai_model=None, ai_critique=False, ai_infer=None, ai_strategy="rank"):
    """Keep the source bytes and write the current best native diagram and diagnostics locally."""
    from .reconstruction_optimizer import optimize_reconstruction
    from .reconstruction_render import reconstruction_renderer

    output_path = Path(output)
    progress_path = Path(progress) if progress is not None else None
    evidence_path = Path(evidence) if evidence is not None else None
    if output_path.exists() or progress_path is not None and progress_path.exists():
        raise FileExistsError("Choose new reconstruction output and progress files")
    if progress_path is not None and output_path.resolve() == progress_path.resolve():
        raise ValueError("Use separate reconstruction output and progress paths")
    if evidence_path is not None:
        evidence_path.mkdir()
        suffix = ".png" if image_bytes.startswith(b"\x89PNG") else ".jpg" if image_bytes.startswith(b"\xff\xd8") else ".webp"
        (evidence_path / ("reference" + suffix)).write_bytes(image_bytes)
    cancel_path = Path(cancel_file) if cancel_file is not None else None

    def interrupted():
        return cancel_path is not None and cancel_path.exists()

    with ExitStack() as stack:
        writer = stack.enter_context(progress_path.open("x", encoding="utf-8", newline="\n")) if progress_path else None
        draw = None

        def render(diagram, frame):
            nonlocal draw
            if draw is None:
                draw = stack.enter_context(reconstruction_renderer(
                    channel=channel, timeout=max(8, max_seconds), interrupted=interrupted,
                ))
            return draw(diagram, frame)

        def report_progress(event):
            if writer is None:
                return
            record = dict(event)
            document = record.pop("diagram", None)
            if document is not None:
                record["faithful"] = _variant(document)
            writer.write(_json(record) + "\n")
            writer.flush()

        def record_accepted(iteration, diagram, png):
            prefix = evidence_path / f"accepted-{iteration:02d}"
            Save(diagram, prefix.with_suffix(".diagram.json"))
            prefix.with_suffix(".png").write_bytes(png)

        def record_review_image(png):
            (evidence_path / "ai-critique.png").write_bytes(png)

        try:
            result = optimize_reconstruction(image_bytes, render,
                                             max_trials=max_trials, max_seconds=max_seconds,
                                             on_progress=report_progress, interrupted=interrupted,
                                             on_accept=record_accepted if evidence_path is not None else None,
                                             node=node, rectification=rectification,
                                             normalize_lighting=normalize_lighting, ai_model=ai_model,
                                             ai_critique=ai_critique, ai_infer=ai_infer, ai_strategy=ai_strategy,
                                             on_review_image=record_review_image if evidence_path is not None else None)
        except (ValueError, OSError, RuntimeError, ImportError, RecursionError) as error:
            if evidence_path is not None:
                (evidence_path / "refusal.json").write_text(_json({"reason": str(error)[:1500]}), encoding="utf-8")
            raise

    final = result["diagram"]
    trajectory = result["trajectory"]
    priority = {"structure": 0, "geometry": 1, "style": 2, "review": 3}
    ledger = sorted(result["ledger"], key=lambda issue: priority[issue["severity"]])
    summary = {field: result[field] for field in ("score", "initial_score", "stop_reason")}
    summary.update(evaluated=len(trajectory), accepted=sum(item["accepted"] for item in trajectory),
                   issue_count=len(ledger), source_regions=len(result["proposal"]["nodes"]),
                   source_connections=len(result["proposal"]["connections"]),
                   reinspected_connections=len(result["reinspection"]))
    if result["ai"] is not None:
        summary["ai"] = result["ai"]
    optimization = {**summary, "ledger": ledger[:24]}
    final = {**final, "metadata": {**final["metadata"], "reconstruction": {
        **final["metadata"]["reconstruction"], "optimization": optimization,
    }}}
    review_ledger = crossing_review_ledger(
        ledger, final, result.get("frame"), result["source_scene"].get("coordinate_frame"),
    )
    report = {**summary, "ledger": review_ledger, "trajectory": trajectory, "phase_seconds": result["phase_seconds"],
              "reference": result["observations"]["reference"], "elapsed_seconds": result["elapsed_seconds"]}
    if evidence_path is not None:
        _save_evidence(evidence_path, result, report, final)
    with output_path.open("x", encoding="utf-8") as stream:
        stream.write(_json({"faithful": _variant(final),
                            "optimization": {**report, "ledger": review_ledger[:96]}}))
