"""Prepare a readable first canvas for a newly opened Studio manifest."""

from importlib.resources import files
import json
import os
from pathlib import Path
import sys
from time import monotonic

from . import ArrangeForFrame, Open, Save, _fail
from .github_actions_source import _require_compatible_actions
from .kubernetes_source import _require_compatible_kubernetes
from .preview import _browser, _document, _layout_changes_allowed, _render
from .source_workflow import _read_source


_FRAME = {"width": 1160, "height": 690}
_TEXT_HARMS = ("clipped", "covered", "lowContrast", "unassessedClips", "unassessedCaptionGaps",
               "distantCaptions", "captionRouteConflicts", "splitWords")


def _checked(report):
    text, routes = report["text"], report["renderedRoutes"]
    if (not text["labels"] or text["smallestPx"] is None or
            not text["occlusionSearchComplete"] or not text["captionRouteSearchComplete"] or
            routes["assessed"] != routes["total"] or not routes["crossingSearchComplete"] or
            not routes["sharedSearchComplete"]):
        return None
    return {
        "labels": text["labels"], **{field: text[field] for field in _TEXT_HARMS},
        "small": text["small"], "minimum": text["smallestPx"],
        "crossings": routes["crossingPairCount"], "shared": routes["sharedPairCount"],
        "crowded": routes["crowdedChannelPairCount"], "crowdingComplete": routes["crowdedChannelSearchComplete"],
    }


def _improves(before, after):
    if after is None or before["labels"] != after["labels"]:
        return False
    guarded = (*_TEXT_HARMS, "small", "crossings", "shared")
    if any(after[field] > before[field] for field in guarded) or after["minimum"] < before["minimum"]:
        return False
    harms_reduced = any(after[field] < before[field] for field in guarded)
    if not after["crowdingComplete"] and (before["crowdingComplete"] or not harms_reduced):
        return False
    # A measurable reduction in visual interference can offset a limited
    # increase in close parallel channels. Improving only the type cannot.
    crowd_growth = after["crowded"] - before["crowded"]
    if crowd_growth > 0 and (not harms_reduced or crowd_growth > 3):
        return False
    return (harms_reduced or after["crowded"] < before["crowded"] or
            after["minimum"] - before["minimum"] >= max(.5, .05 * before["minimum"]))


def _priority(metrics):
    return (sum(metrics[field] for field in _TEXT_HARMS), metrics["small"],
            metrics["crossings"], metrics["shared"], -metrics["minimum"], metrics["crowded"])


def _compose(source, channel, timeout=15):
    """Return a measured detached proposal, or keep the intact imported graph."""
    if not 2 <= len(source["nodes"]) <= 75 or len(source["edges"]) > 150:
        return source, {"layout": "retained", "reason": "scope"}

    deadline = monotonic() + timeout

    def remaining():
        seconds = deadline - monotonic()
        if seconds <= 0:
            raise TimeoutError("First-view review budget expired")
        return seconds

    measure = files(__package__).joinpath("assets/preview.js").read_text(encoding="utf-8")
    original, native = _document(source)
    with _browser(None if channel == "chromium" else channel, max(1, int(remaining() * 1000))) as browser:
        from playwright.sync_api import Error as PreviewError

        def inspect(document, prepared):
            return _checked(_render(browser, document, prepared, _FRAME, 14, measure,
                                    max(1, int(remaining() * 1000)), capture=False))

        before = inspect(original, native)
        if before is None:
            return source, {"layout": "retained", "reason": "coverage"}
        best, selected = source, before
        direction = source["LayoutParams"]["direction"]
        alternate = {"LR": "TB", "RL": "BT", "TB": "LR", "BT": "RL"}[direction]
        plans = ((direction, 24), (direction, 0), (alternate, 20))
        seen = {native}
        for layout_direction, font in plans:
            if deadline - monotonic() < 2.5:
                break
            seed = {**source, "LayoutParams": {**source["LayoutParams"], "direction": layout_direction}}
            try:
                trial = ArrangeForFrame(seed, **_FRAME, reflow=True, minimum_font_size=font,
                                        timeout=min(6, remaining()))
                candidate, prepared = _document(trial)
                if prepared in seen or not _layout_changes_allowed(
                        original, candidate, True, "node", min(4, remaining()), enlarge=True):
                    continue
                seen.add(prepared)
                after = inspect(candidate, prepared)
                if _improves(before, after) and _priority(after) < _priority(selected):
                    best, selected = candidate, after
            except PreviewError:
                # A later optional render cannot invalidate a candidate
                # whose native fields and paint have already been checked.
                break
            except (TimeoutError, ValueError):
                continue
            # Stop once the starting direction already fits all text cleanly.
            if best is not source and not selected["small"] and not any(
                    selected[field] for field in (*_TEXT_HARMS, "crossings", "shared", "crowded")):
                break
    receipt = {"layout": "composed" if best is not source else "retained",
               "before": before, "after": selected}
    if best is source:
        receipt["reason"] = "no-improvement"
    return best, receipt


def _main(source_path, folder, mode, previous_path=None):
    prior = Open(previous_path) if previous_path is not None else None
    selection, prior_kind = None, None
    if prior is not None:
        info = prior["metadata"].get("source") if prior["format"] == "DiagramEngine" else None
        format = info.get("format") if isinstance(info, dict) else None
        if format == "kubernetes-manifest":
            prior_kind, selection = "kubernetes", info.get("namespaces")
        elif format == "github-actions-workflow":
            prior_kind, selection = "github-actions", info.get("selected_jobs")
        else:
            _fail("Refresh from an earlier Kubernetes or GitHub Actions source")
    kind, source = _read_source(Path(source_path), "auto", selection)
    if prior_kind is not None and kind != prior_kind:
        _fail("Use the same kind of prepared source to refresh these declarations")
    if prior_kind == "kubernetes":
        _require_compatible_kubernetes(prior, source)
    elif prior_kind == "github-actions":
        _require_compatible_actions(prior, source)
    output = Path(folder)
    Save(source, output / "source.diagram.json")
    if mode == "read":
        return
    channel = os.environ.get("DIAGRAMENGINE_PREVIEW_CHANNEL", "chrome")
    try:
        selected, receipt = _compose(source, channel)
        if receipt["layout"] == "composed":
            Save(selected, output / "composed.diagram.json")
    except (TimeoutError, ValueError, OSError):
        receipt = {"layout": "retained", "reason": "review-unavailable"}
    (output / "layout.json").write_text(json.dumps(receipt), encoding="utf-8")


if __name__ == "__main__":
    _main(*sys.argv[1:])
