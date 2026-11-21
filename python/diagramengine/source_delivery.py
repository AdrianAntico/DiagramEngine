"""Render and review competing native publications before choosing one."""

from collections import Counter, deque
from contextlib import ExitStack
from dataclasses import dataclass
from hashlib import sha256
from importlib.resources import files
import json
import math
import os
from pathlib import Path
from time import monotonic
from typing import Literal

from . import Assets, Open, _fail, _kernel, _key
from .multiscale import PublicationParams as _PublicationParams
from .multiscale import ComposePublication, RefreshPublication
from .preview import _browser, _document, _json_bytes, _mkdir, _page, _write_artifacts
from .source_hierarchy import ComposeSourcePublication


@dataclass(frozen=True)
class SourceDeliveryParams:
    """Choose a reading objective and bound the measured native design search."""

    max_candidates: int = 4
    refinement_passes: int = 1
    max_review_pages: int = 200
    redesign_trials: int = 4
    objective: Literal["balanced", "briefing", "trace", "flow"] = "balanced"


_DEFAULT_DELIVERY = SourceDeliveryParams()


class _BudgetExhausted(Exception):
    pass


def _settings(settings, channel, evidence, timeout):
    if not isinstance(settings, SourceDeliveryParams):
        _fail("Use the named SourceDeliveryParams constructor")
    for name, low, high in (("max_candidates", 1, 5), ("refinement_passes", 0, 3),
                            ("max_review_pages", 1, 500), ("redesign_trials", 0, 4)):
        value = getattr(settings, name)
        if type(value) is not int or not low <= value <= high:
            _fail(f"{name} must be a whole number between {low} and {high}")
    if type(settings.objective) is not str or settings.objective not in ("balanced", "briefing", "trace", "flow"):
        _fail("Source delivery objective must be balanced, briefing, trace or flow")
    if (type(timeout) not in (float, int) or not math.isfinite(timeout) or not 0 < timeout <= 120):
        _fail("Source delivery timeout must be positive and at most 120 seconds")
    if channel is None:
        channel = os.environ.get("DIAGRAMENGINE_PREVIEW_CHANNEL") or None
    if channel not in (None, "chrome", "msedge"):
        _fail("Source delivery channel must be chrome, msedge or None for installed Playwright Chromium")
    if evidence is None:
        return channel, None
    try:
        destination = Path(evidence)
    except TypeError:
        _fail("Source delivery evidence must be a directory path")
    if destination.exists() or destination.is_symlink() or not destination.parent.is_dir():
        _fail("Source delivery evidence needs a new directory under an existing parent")
    return channel, destination


def _remaining(deadline):
    seconds = deadline - monotonic()
    if seconds <= 0:
        raise _BudgetExhausted("Rendering time budget exhausted")
    return seconds


def _native_bytes(value):
    return json.dumps(value, ensure_ascii=True, allow_nan=False, sort_keys=True, separators=(",", ":")).encode("ascii")


def _exact_native(before, after):
    if type(before) in (int, float) and type(after) in (int, float):
        return before == after and (before != 0 or math.copysign(1, before) == math.copysign(1, after))
    if type(before) is not type(after):
        return False
    if isinstance(before, dict):
        return before.keys() == after.keys() and all(_exact_native(value, after[key]) for key, value in before.items())
    if isinstance(before, list):
        return len(before) == len(after) and all(_exact_native(x, y) for x, y in zip(before, after))
    return before == after


def _validate_book(book, source):
    """Check the exact archive, one original relationship home and link accessibility."""
    pages = book["pages"][:-1]
    if not _exact_native(book["pages"][-1], source):
        _fail("Candidate did not preserve its exact source appendix")
    index = pages[0]["metadata"]["publicationIndex"]
    if _key(index["source"]) != _key(source["id"]):
        _fail("Candidate did not preserve its typed source identity")
    by_id = {_key(page["id"]): page for page in pages}
    original_nodes = {_key(node["id"]): node for node in source["nodes"]}
    originals = {_key(edge["id"]): edge for edge in source["edges"]}
    homes = {_key(row["id"]): _key(row["page"]) for row in index["edges"]}
    node_homes = {_key(row["id"]): _key(row["page"]) for row in index["nodes"]}
    if (set(homes) != set(originals) or set(node_homes) != set(original_nodes) or
        len(homes) != len(index["edges"]) or len(node_homes) != len(index["nodes"])):
        _fail("Candidate does not index every original relationship and entity once")

    found = Counter()
    links = {}
    node_records = {identity: {_key(node["id"]): node for node in page["nodes"]} for identity, page in by_id.items()}
    for identity, page in by_id.items():
        for edge in page["edges"]:
            edge_key = _key(edge["id"])
            if edge_key not in originals:
                refs = edge["metadata"].get("source_connections", [])
                if not refs or any(_key(ref) not in originals for ref in refs):
                    _fail("Candidate added a relationship without declared source references")
                continue
            before = originals[edge_key]
            attrs = ("source", "target", "label", "metadata")
            fields = ("direction", "source_port", "target_port")
            if (homes[edge_key] != identity or
                any(not _exact_native(edge[attr], before[attr]) for attr in attrs) or
                any(edge["EdgeParams"][field] != before["EdgeParams"][field] for field in fields)):
                _fail("Candidate changed an original relationship or its indexed home")
            found[edge_key] += 1
        page_links = page["metadata"]["publication"]["links"]
        targets = []
        for link in page_links:
            destination = _key(link["page"])
            if (_key(link["node"]) not in node_records[identity] or destination not in by_id or
                ("target" in link and _key(link["target"]) not in node_records[destination])):
                _fail("Candidate contains an invalid publication navigation link")
            targets.append(destination)
        links[identity] = targets
    if set(found) != set(originals) or any(count != 1 for count in found.values()):
        _fail("Candidate did not preserve exactly one editable home per original relationship")
    for identity, home in node_homes.items():
        original = original_nodes[identity]
        indexed = node_records.get(home, {}).get(identity)
        if indexed is None or any(not _exact_native(indexed[field], original[field])
                                  for field in ("label", "ports", "NodeContentParams")):
            _fail("Candidate did not preserve an indexed editable entity and its interfaces")

    start = _key(pages[0]["id"])
    steps = {start: 0}
    queue = deque([start])
    while queue:
        at = queue.popleft()
        for target in links[at]:
            if target not in steps:
                steps[target] = steps[at] + 1
                queue.append(target)
    if set(steps) != set(by_id):
        _fail("Candidate has a page unreachable from its overview links")
    depth = [steps[home] for home in (*homes.values(), *node_homes.values())]
    relationship_steps = [steps[home] for home in homes.values()]
    directed = {identity for identity, edge in originals.items() if edge["EdgeParams"]["direction"] == "directed"}
    forward = _forward_overview(pages[0], directed)
    return {
        "exactAppendix": True, "typedEntities": len(node_homes), "editableRelationships": len(found),
        "allDerivedPagesReachable": True, "longestLinkPath": max(steps.values()),
        "meanLinkSteps": round(sum(depth) / max(1, len(depth)), 3),
        "meanRelationshipLinkSteps": round(sum(relationship_steps) / max(1, len(relationship_steps)), 3),
        "relationshipsWithinOneLink": sum(distance <= 1 for distance in relationship_steps),
        "directedRelationships": len(directed), "forwardOverviewRelationships": len(forward),
    }


def _forward_overview(page, directed):
    direction = page["LayoutParams"]["direction"]
    axis, size = ("x", "width") if direction in ("LR", "RL") else ("y", "height")
    sign = 1 if direction in ("LR", "TB") else -1
    centers = {_key(node["id"]): node["NodeParams"][axis] + node["NodeParams"][size] / 2
               for node in page["nodes"]}
    represented = set()
    for edge in page["edges"]:
        if (edge["EdgeParams"]["direction"] != "directed" or
                edge["EdgeParams"]["arrowhead"] == "none" or edge["EdgeStyleParams"]["opacity"] == 0 or
                sign * (centers[_key(edge["target"])] - centers[_key(edge["source"])]) <= 0):
            continue
        records = edge["metadata"].get("source_connections", [edge["id"]])
        represented.update(_key(identity) for identity in records if _key(identity) in directed)
    return represented


_RENDER_PAGE = """async ({native, inputs, timeout}) => {
    const root = document.createElement('div');
    root.dataset.deMount = '';
    document.body.replaceChildren(root);
    DiagramEngineRuntime.mount(root, native, {mode: 'reader'});
    let timer;
    try {
        const measure = (__MEASURE__);
        const deadline = new Promise(resolve => {
            timer = setTimeout(() => resolve(null), timeout);
        });
        return await Promise.race([measure(inputs), deadline]);
    } finally { clearTimeout(timer); }
}"""


class _RenderedPages:
    def __init__(self, page, frame, maximum, deadline):
        self.page = page
        self.frame = frame
        self.maximum = maximum
        self.deadline = deadline
        self.cache = {}
        self.examined = 0
        meter = files(__package__).joinpath("assets/preview.js").read_text(encoding="utf-8")
        self.measure = _RENDER_PAGE.replace("__MEASURE__", meter)

    @staticmethod
    def paint_digest(value):
        # Publication receipts change independently of the exact native paint input.
        seed = {**value, "metadata": {k: v for k, v in value["metadata"].items()
                if k not in ("publicationIndex", "publicationAppearance", "publicationLayout", "publicationMetrics")}}
        return sha256(_native_bytes(seed)).hexdigest()

    def measure_page(self, value, *, snapshot=False, digest=None):
        digest = self.paint_digest(value) if digest is None else digest
        if not snapshot and digest in self.cache:
            return self.cache[digest]
        if not snapshot and self.examined == self.maximum:
            raise _BudgetExhausted("Rendered page budget exhausted")
        value, native = _document(value)
        inputs = {
            "minimum": self.frame["minimum_label"],
            "nodeLabels": [(node["id"], node["label"]) for node in value["nodes"] if node["label"]],
            "edgeLabels": [(edge["id"], edge["label"]) for edge in value["edges"] if edge["label"]],
            "edges": [{field: edge[field] for field in ("id", "source", "target")} for edge in value["edges"]],
            "parents": [(node["id"], node["NodeParams"]["parent"]) for node in value["nodes"]],
            "groups": [node["id"] for node in value["nodes"] if node["NodeParams"]["shape"] == "group"],
        }
        rendered = self.page.evaluate(self.measure, {
            "native": native.decode("ascii"), "inputs": inputs, "timeout": max(1, int(_remaining(self.deadline) * 1000)),
        })
        if rendered is None:
            raise _BudgetExhausted("Rendering time budget exhausted")
        svg = rendered.pop("svg")
        if snapshot:
            return svg.encode("utf-8"), self.page.screenshot(
                animations="disabled", timeout=max(1, int(_remaining(self.deadline) * 1000)),
            )
        self.examined += 1
        routes = rendered["renderedRoutes"]
        route_fields = ("total", "strokedPaths", "assessed", "unsupported", "omitted",
                        "crossingPairCount", "sharedPairCount", "crowdedChannelPairCount",
                        "crossingSearchComplete", "sharedSearchComplete", "crowdedChannelSearchComplete")
        row = {
            "id": value["id"], "title": value["title"],
            "kind": value["metadata"]["publication"]["kind"],
            "nativePaintSha256": digest, "text": rendered["text"],
            "renderedRoutes": {field: routes[field] for field in route_fields},
            "composition": rendered["composition"], "occupiedFrameRatio": rendered["occupiedFrameRatio"],
            "captionPlates": rendered["captionPlates"], "viewBox": rendered["viewBox"],
            "findings": rendered["findings"][:24],
            "findingsOmitted": rendered["findingsOmitted"] + max(0, len(rendered["findings"]) - 24),
        }
        self.cache[digest] = row
        return row


def _summarize(pages, structure, minimum_label):
    text = [page["text"] for page in pages]
    routes = [page["renderedRoutes"] for page in pages]
    totals = {key: sum(page[key] for page in text) for key in (
        "labels", "clipped", "covered", "small", "lowContrast", "splitWords",
        "unassessedClips", "distantCaptions", "captionRouteConflicts", "contrastUnassessed",
    )}
    totals["smallestPx"] = min((page["smallestPx"] for page in text if page["smallestPx"] is not None), default=None)
    totals["smallShare"] = round(totals["small"] / max(1, totals["labels"]), 4)
    result = {
        "structural": structure, "pageCount": len(pages) + 1, "derivedPageCount": len(pages),
        "relationshipPages": sum(page["kind"] == "relationships" for page in pages), "text": totals,
        "crossingPairs": sum(row["crossingPairCount"] for row in routes),
        "sharedPairs": sum(row["sharedPairCount"] for row in routes),
        "crowdedChannelPairs": sum(row["crowdedChannelPairCount"] for row in routes),
        "strokedPaths": sum(row["strokedPaths"] for row in routes),
        "worstPageCrossings": max(row["crossingPairCount"] for row in routes),
        "overviewCrossings": routes[0]["crossingPairCount"],
        "overviewMinimumPx": text[0]["smallestPx"],
        "overviewBelowSizeShare": round(text[0]["small"] / max(1, text[0]["labels"]), 4),
        "minimumLabelPx": minimum_label,
        "lowOccupancyPages": sum(0 < page["occupiedFrameRatio"] < .12 for page in pages),
        "complete": all(row["assessed"] == row["strokedPaths"] and row["crossingSearchComplete"] and
                        row["sharedSearchComplete"] and row["crowdedChannelSearchComplete"] for row in routes)
                    and all(row["occlusionSearchComplete"] and row["captionRouteSearchComplete"] for row in text),
    }
    return result


def _delivery_findings(summary):
    """Keep material review findings visible even when the baseline wins."""
    findings = []
    if not summary["complete"]:
        findings.append({"metric": "coverage", "count": 1,
                         "message": "Some route or text checks reached their assessment limit."})
    messages = {
        "clipped": "Some labels are clipped.",
        "covered": "Some labels are covered by other objects.",
        "small": "Some labels are below the requested reading size.",
        "lowContrast": "Some labels have low measured contrast.",
        "unassessedClips": "Some label clipping could not be assessed.",
        "captionRouteConflicts": "Some captions intersect unrelated connectors.",
        "distantCaptions": "Some captions sit too far from their connector.",
        "splitWords": "Some labels break within words.",
    }
    findings.extend({"metric": name, "count": summary["text"][name], "message": message}
                    for name, message in messages.items() if summary["text"][name])
    return findings


def _difference(candidate, current, *, local=False):
    """Compare visible defects, technical readability and publication economy in their own units."""
    vetoes, gains = [], []
    if not candidate["complete"] or not current["complete"]:
        vetoes.append("incomplete rendered route or text assessment")
    before, after = current["text"], candidate["text"]
    for name in ("clipped", "covered", "lowContrast", "unassessedClips", "captionRouteConflicts",
                 "distantCaptions", "splitWords"):
        if after[name] > before[name]:
            vetoes.append(f"more {name}")
        elif after[name] < before[name]:
            gains.append(f"fewer {name}")
    if (after["smallShare"] > before["smallShare"] + max(.035, before["smallShare"] * .2) or
        before["smallestPx"] and after["smallestPx"] and after["smallestPx"] < before["smallestPx"] * .82 - .25):
        vetoes.append("substantial decline in fitted text readability")
    old_overview, new_overview = current["overviewMinimumPx"], candidate["overviewMinimumPx"]
    # A tall sparse overview may fit at oversized type. Protect the requested
    # reading size before protecting that incidental magnification.
    if old_overview and new_overview and new_overview < min(current["minimumLabelPx"], old_overview * .8 - .25):
        vetoes.append("overview typography became substantially smaller")
    if (before["smallShare"] - after["smallShare"] >= .035 or
        before["smallestPx"] and after["smallestPx"] and after["smallestPx"] >= before["smallestPx"] + .7):
        gains.append("more readable fitted text")

    for field, fraction in (("crossingPairs", .15), ("sharedPairs", .2),
                            ("crowdedChannelPairs", .22), ("worstPageCrossings", .25)):
        old, new = current[field], candidate[field]
        if new > old + (0 if local else max(2, old * .12)):
            vetoes.append(f"more {field}")
        elif old - new >= (1 if local else max(2, old * fraction)):
            gains.append(f"fewer {field}")
    if candidate["overviewCrossings"] > current["overviewCrossings"] + (0 if local else 2):
        vetoes.append("increased route crossings in the overview")
    if candidate["pageCount"] > current["pageCount"] + max(4, current["pageCount"] * .25):
        vetoes.append("substantially more publication pages")
    if candidate["structural"]["meanLinkSteps"] > current["structural"]["meanLinkSteps"] + 1.1:
        vetoes.append("original records require substantially more link steps")
    if current["pageCount"] - candidate["pageCount"] >= 2:
        gains.append("fewer publication pages")
    tradeoffs = {
        "pageCount": candidate["pageCount"] - current["pageCount"],
        "relationshipPages": candidate["relationshipPages"] - current["relationshipPages"],
        "overviewCrossings": candidate["overviewCrossings"] - current["overviewCrossings"],
        "meanLinkSteps": round(candidate["structural"]["meanLinkSteps"] - current["structural"]["meanLinkSteps"], 3),
    }
    if old_overview is not None and new_overview is not None:
        tradeoffs["overviewMinimumPx"] = round(new_overview - old_overview, 3)
    return {
        "accepted": not vetoes and bool(gains), "gains": gains, "vetoes": vetoes,
        "tradeoffs": tradeoffs,
    }


def _admission_comparison(summary, reference, *, local=False):
    result = {**_difference(summary, reference, local=local), "permittedTradeoffs": []}
    if local or result["vetoes"] != ["more splitWords"]:
        return result
    # Permit at most two additional wrapped words when the type remains
    # comfortably readable and the architecture materially improves routes.
    gains = set(result["gains"])
    route_gains = {"fewer crossingPairs", "fewer sharedPairs", "fewer crowdedChannelPairs"}
    minimum = summary["text"]["smallestPx"]
    if (summary["text"]["splitWords"] <= reference["text"]["splitWords"] + 2 and
            minimum is not None and minimum >= summary["minimumLabelPx"] and
            summary["pageCount"] <= reference["pageCount"] and
            "more readable fitted text" in gains and gains & route_gains):
        result.update(accepted=True, vetoes=[],
                      permittedTradeoffs=["Wrapped words in exchange for readable type and clearer routes"])
    return result


def _objective_comparison(result, summary, reference, objective):
    if objective == "balanced":
        return result
    if objective == "briefing":
        target = summary["minimumLabelPx"]
        old_floor = min(target, reference["overviewMinimumPx"] or 0)
        new_floor = min(target, summary["overviewMinimumPx"] or 0)
        minimum_delta = round(new_floor - old_floor, 3)
        undersize_delta = round(summary["overviewBelowSizeShare"] - reference["overviewBelowSizeShare"], 4)
        measurements = {"overviewMinimumTowardTargetPx": minimum_delta, "overviewBelowSizeShare": undersize_delta}
        improved = ((undersize_delta <= -.06 and minimum_delta >= -.25) or
                    (minimum_delta >= .8 and undersize_delta <= .01))
        declined = undersize_delta > .03 or minimum_delta < -.55
        gain, loss = "more readable briefing overview", "briefing overview became harder to read"
    elif objective == "trace":
        old, new = reference["structural"], summary["structural"]
        steps_delta = round(new["meanRelationshipLinkSteps"] - old["meanRelationshipLinkSteps"], 3)
        direct_delta = new["relationshipsWithinOneLink"] - old["relationshipsWithinOneLink"]
        share_delta = direct_delta / max(1, old["editableRelationships"])
        measurements = {"meanRelationshipLinkSteps": steps_delta, "relationshipsWithinOneLink": direct_delta}
        improved = ((steps_delta <= -.15 and share_delta >= -.025) or
                    (share_delta >= .1 and steps_delta <= .05))
        declined = steps_delta > .15 or share_delta < -.05
        gain, loss = "shorter navigation to original relationships", "original relationships became harder to reach"
    else:
        old, new = reference["structural"], summary["structural"]
        forward_delta = new["forwardOverviewRelationships"] - old["forwardOverviewRelationships"]
        share_delta = forward_delta / max(1, old["directedRelationships"])
        measurements = {"forwardOverviewRelationships": forward_delta, "forwardOverviewShare": round(share_delta, 3)}
        improved = share_delta >= .15
        declined = share_delta < -.05
        gain, loss = "more source relationships read forward in the overview", "fewer source relationships read forward"
    result["objectiveComparison"] = {"objective": objective, "deltas": measurements}
    if improved and not declined:
        result["gains"].append(gain)
    if declined:
        result["vetoes"].append(loss)
    result["accepted"] = bool(result["gains"]) and not result["vetoes"]
    return result


def _admission(candidate, incumbent, baseline, *, local=False, objective="balanced"):
    summary = candidate["summary"]
    comparison = _objective_comparison(_admission_comparison(summary, incumbent["summary"], local=local),
                                       summary, incumbent["summary"], objective)
    origin = (comparison if incumbent is baseline else
              _objective_comparison(_admission_comparison(summary, baseline["summary"]),
                                    summary, baseline["summary"], objective))
    return {**comparison, "comparedWith": incumbent["id"], "baseline": origin,
            "accepted": comparison["accepted"] and origin["accepted"]}


def _candidate(renderer, book, source, identity, strategy):
    started = monotonic()
    structure = _validate_book(book, source)
    signatures = [renderer.paint_digest(page) for page in book["pages"][:-1]]
    required = len(set(signatures) - renderer.cache.keys())
    left = renderer.maximum - renderer.examined
    if required > left:
        raise _BudgetExhausted(f"Complete book needs {required} new page measurements, with {left} remaining")
    rows = [renderer.measure_page(page, digest=digest) for page, digest in zip(book["pages"][:-1], signatures)]
    return {"id": identity, "strategy": strategy, "status": "reviewed",
            "pages": rows, "summary": _summarize(rows, structure, renderer.frame["minimum_label"]),
            "verificationSeconds": round(monotonic() - started, 3)}


def _busy_page(row):
    return (row["renderedRoutes"]["crossingPairCount"], row["text"]["captionRouteConflicts"],
            row["renderedRoutes"]["crowdedChannelPairCount"], row["text"]["small"])


def _repair_seed(evaluated, book, current, original):
    repairable = {
        "more captionRouteConflicts", "more distantCaptions", "more splitWords",
        "substantial decline in fitted text readability", "overview typography became substantially smaller",
    }
    choices = []
    for trial, candidate in evaluated:
        if candidate is current:
            continue
        against_current = _difference(candidate["summary"], current["summary"])
        against_original = _difference(candidate["summary"], original["summary"])
        vetoes = set(against_current["vetoes"]) | set(against_original["vetoes"])
        if not against_current["gains"] or not against_original["gains"] or not vetoes or not vetoes <= repairable:
            continue
        # Prefer a different architecture with a pronounced routing gain and
        # just one type of visible complaint that a local edit might remove.
        summary = candidate["summary"]
        choices.append(((len(vetoes), summary["crossingPairs"], summary["pageCount"]), trial, candidate))
    if not choices:
        return book, current
    _, trial, candidate = min(choices, key=lambda choice: choice[0])
    return trial, candidate


def _sample(renderer, book, record, artifacts):
    if artifacts is None:
        return
    from playwright.sync_api import TimeoutError as PreviewTimeout

    # Evidence recording should not determine which candidate can be measured.
    leader = max(range(1, len(record["pages"])), key=lambda i: _busy_page(record["pages"][i]), default=None)
    available = {}
    record["evidence"] = available
    for role, index in (("overview", 0), ("detail", leader)):
        if index is None:
            continue
        try:
            svg, png = renderer.measure_page(book["pages"][index], snapshot=True)
        except (_BudgetExhausted, PreviewTimeout):
            record["evidenceStatus"] = "Time budget exhausted before capturing all representative pages"
            break
        prefix = f"{record['id']}-{role}"
        artifacts[prefix + ".svg"] = svg
        artifacts[prefix + ".png"] = png
        available[role] = {
            "id": record["pages"][index]["id"], "svg": prefix + ".svg", "png": prefix + ".png",
            "svgSha256": sha256(svg).hexdigest(), "pngSha256": sha256(png).hexdigest(),
        }


def _refine(renderer, book, current, source, protected, passes, node, review, *, objective="balanced"):
    publication_index = book["pages"][0]["metadata"]["publicationIndex"]
    frame = publication_index["frame"]
    relationship_homes = Counter(_key(edge["page"]) for edge in publication_index["edges"])
    attempted = set()
    for _ in range(passes):
        eligible = []
        for index, row in enumerate(current["pages"]):
            if row["id"] in protected or row["id"] in attempted:
                continue
            text = row["text"]
            caption_problem = text["captionRouteConflicts"] + text["distantCaptions"]
            obstruction = text["clipped"] + text["covered"]
            typography_problem = text["small"] + text["splitWords"]
            if caption_problem or typography_problem or obstruction:
                # Match the limited render budget to the intended reading task.
                objective_page = (
                    objective == "briefing" and index == 0 or
                    objective == "trace" and relationship_homes[_key(row["id"])] > 0
                )
                kind = "captions" if caption_problem else "typography"
                if objective == "briefing" and index == 0 and (text["covered"] or text["splitWords"]):
                    kind = "opening-clearance"
                eligible.append(((objective_page, obstruction, caption_problem, typography_problem,
                                  _busy_page(row)), index, kind))
        if not eligible:
            break
        _, index, kind = max(eligible)
        page = book["pages"][index]
        row = current["pages"][index]
        attempted.add(row["id"])
        attempt = {"page": row["id"], "kind": kind, "before": row}
        review.append(attempt)
        operation = {"operation": "refineSourceDeliveryPage", "page": page, "frame": frame, "kind": kind}
        if kind == "captions" and row["captionPlates"]:
            operation["measurements"] = {"captions": row["captionPlates"], "viewBox": row["viewBox"]}
        if kind == "opening-clearance":
            covered = {_key(item["id"]) for item in row["findings"]
                       if item["kind"] == "edge" and "covered-text" in item["issues"]}
            operation["measurements"] = {
                "captions": [item for item in row["captionPlates"] if _key(item["id"]) in covered],
                "splitNodes": [item["id"] for item in row["findings"]
                               if item["kind"] == "node" and "split-word" in item["issues"]],
            }
            if not any(operation["measurements"].values()):
                attempt.update(status="no-change", reason="No measured caption cover or split node label")
                continue
        try:
            trial = _kernel(operation, node, _remaining(renderer.deadline))
            if not trial["changedIds"]:
                attempt["status"] = "no-change"
                continue
            proposed = {**book, "pages": [*book["pages"][:index], trial["page"], *book["pages"][index + 1:]]}
            structure = _validate_book(proposed, source)
            updated = renderer.measure_page(trial["page"])
        except (_BudgetExhausted, ValueError) as error:
            attempt.update(status="refused", reason=str(error)[:500])
            continue
        rows = [*current["pages"][:index], updated, *current["pages"][index + 1:]]
        summary = _summarize(rows, structure, frame["minimum_label"])
        result = _objective_comparison(_difference(summary, current["summary"], local=True),
                                       summary, current["summary"], objective)
        attempt.update(status="retained" if result["accepted"] else "rejected",
                       after=updated, changedIds=trial["changedIds"], decision=result)
        if result["accepted"]:
            book = proposed
            current = {**current, "id": f"{current['id']}-refined", "pages": rows, "summary": summary}
    return book, current


def _design_diagnosis(book, record):
    """Distinguish repeated congestion and density from isolated paint defects."""
    pages = []
    repeated_hubs = Counter()
    for page, row in zip(book["pages"][:-1], record["pages"], strict=True):
        text, routes = row["text"], row["renderedRoutes"]
        conflicts = text["captionRouteConflicts"] + text["covered"]
        labels, paths = text["labels"], routes["strokedPaths"]
        degrees = Counter(_key(edge[end]) for edge in page["edges"] for end in ("source", "target")
                          if _key(edge["source"]) != _key(edge["target"]))
        maximum_degree = max(degrees.values(), default=0)
        if row["kind"] == "relationships" and maximum_degree >= max(6, len(page["edges"]) * .65):
            repeated_hubs.update([degrees.most_common(1)[0][0]])
        reasons = []
        if conflicts >= max(3, math.ceil(labels * .16)):
            reasons.append("caption corridors are overloaded")
        if paths >= 8 and maximum_degree >= 6 and routes["crowdedChannelPairCount"] >= paths * 2:
            reasons.append("high fan-out shares connector channels")
        if labels >= 14 and text["small"] >= max(6, math.ceil(labels * .45)):
            reasons.append("the detail is too dense for the requested reading size")
        if row["kind"] == "overview" and paths >= 10 and routes["crossingPairCount"] >= paths:
            reasons.append("the overview carries too many crossing routes")
        if reasons:
            pages.append({"id": row["id"], "kind": row["kind"], "reasons": reasons,
                          "conflicts": conflicts, "maximumDegree": maximum_degree,
                          "renderedPaths": paths, "crowdedPairs": routes["crowdedChannelPairCount"],
                          "belowSize": text["small"]})
    organization = []
    if (record["summary"]["structural"]["longestLinkPath"] >= 4 and
            max(repeated_hubs.values(), default=0) >= 6):
        organization.append("the same dependency interface recurs across chained relationship pages")
    status = "structural" if pages or organization else "local" if _delivery_findings(record["summary"]) else "clear"
    return {"class": status, "pages": pages, "organization": organization}


def _redesign_proposals(source, diagnosis, renderer, node, objective):
    component = "component-columns", 2, None, None, "columns"
    if objective == "balanced":
        yield component
    if objective == "flow":
        yield "dependency-flow", 4, None, "dependency-flow", "columns"
    request = {"operation": "sourceRedesignPlans", "document": source,
               "options": {"max_leaf_nodes": 24, "max_depth": 4}}
    partitions = _kernel(request, node, _remaining(renderer.deadline))["candidates"]
    plans = {entry["strategy"]: entry["plan"] for entry in partitions}
    scope, role = plans.get("dependency-scope"), plans.get("dependency-role")
    if scope is not None and objective != "trace":
        yield "repartition-scopes", 3, scope, "dependency-pages", "columns"
    edges = source["edges"]
    flat = all(item["NodeParams"]["parent"] is None for item in source["nodes"])
    anchors = min(len({_key(edge[side]) for edge in edges}) for side in ("source", "target"))
    if (flat and len(edges) >= 24 and 2 <= anchors <= min(60, math.ceil(len(edges) / 4)) and
            all(edge["EdgeParams"]["direction"] == "directed" and _key(edge["source"]) != _key(edge["target"])
                for edge in edges)):
        yield "dependency-catalog", 4, None, "dependency-catalog", "columns"
        yield "wide-dependency-catalog", 5, None, "dependency-catalog", "lanes"
    elif flat and (role is not None or scope is not None) and edges and any(
            all(anchor in {_key(edge["source"]), _key(edge["target"])} for edge in edges)
            for anchor in {_key(edges[0]["source"]), _key(edges[0]["target"])}):
        chosen = role if role is not None else scope
        if objective == "trace":
            yield "direct-dependency-atlas", 4, chosen, "dependency-atlas", "direct"
        yield "dependency-atlas", 4, chosen, "dependency-atlas", "columns"
        yield "wide-dependency-atlas", 5, chosen, "dependency-atlas", "lanes"
    elif any(page["kind"] == "relationships" and page["renderedPaths"] > 24 for page in diagnosis["pages"]):
        yield "bounded-relationship-sheets", 4, None, "relationship-sheets", "columns"
        yield "roomy-relationship-sheets", 5, None, "relationship-sheets", "lanes"
    if scope is not None and objective == "trace":
        yield "repartition-scopes", 3, scope, "dependency-pages", "columns"
    if objective != "balanced" and diagnosis["class"] == "structural":
        yield component


def _redesign(renderer, source, book, selected, whole, settings, node, candidates, captures):
    initial = _design_diagnosis(book, selected)
    history = {"initial": initial, "trials": [], "remaining": initial}
    objective = settings.objective
    if not settings.redesign_trials or (objective == "balanced" and initial["class"] != "structural"):
        return book, selected, history
    attempted = 0
    try:
        proposals = _redesign_proposals(source, initial, renderer, node, objective)
        while attempted < settings.redesign_trials:
            if objective == "balanced" and history["remaining"]["class"] != "structural":
                break
            proposal_spec = next(proposals, None)
            if proposal_spec is None:
                break
            name, level, plan, architecture, variant = proposal_spec
            attempted += 1
            scope = [row["id"] for row in history["remaining"]["pages"]]
            trial = {"id": name, "level": level, "observedPages": scope, "status": "refused"}
            history["trials"].append(trial)
            started = monotonic()
            before = renderer.examined
            try:
                if level == 2:
                    if not scope:
                        trial.update(status="unchanged", reason="The remaining defect concerns book navigation")
                        continue
                    request = {"operation": "recomposeDependencyPages", "publication": book,
                               "ids": scope, "variant": variant}
                    change = _kernel(request, node, _remaining(renderer.deadline))
                    if not change["changed"]:
                        trial.update(status="unchanged", reason="No damaged page admitted dependency corridors")
                        continue
                    proposal = Open(change["publication"])
                    trial["recomposedPages"] = change["changed"]
                else:
                    if architecture == "relationship-sheets":
                        hierarchy = book["pages"][0]["metadata"]["publicationIndex"].get("sourceHierarchy")
                        if hierarchy:
                            plan = _kernel({"operation": "decomposeSource", "document": source,
                                            "options": hierarchy["options"]}, node, _remaining(renderer.deadline))
                    request = {"operation": "composeSourceArchitecture", "document": source, "plan": plan,
                               "previous": book, "frame": renderer.frame,
                               "architecture": {"version": 2 if architecture == "dependency-atlas" else 1,
                                                "kind": architecture, "variant": variant}}
                    proposal = Open(_kernel(request, node, _remaining(renderer.deadline)))
                generation_seconds = monotonic() - started
                candidate = _candidate(renderer, proposal, source, name, name)
            except _BudgetExhausted as error:
                trial.update(status="budget", reason=str(error))
                continue
            except ValueError as error:
                trial["reason"] = str(error)[:500]
                continue
            candidate["decision"] = _admission(candidate, selected, whole, objective=objective)
            candidate["generationSeconds"] = round(generation_seconds, 3)
            candidates.append(candidate)
            if captures is not None:
                captures.append((proposal, candidate))
            diagnosis = _design_diagnosis(proposal, candidate)
            accepted = candidate["decision"]["accepted"]
            trial.update(status="retained" if accepted else "rejected", decision=candidate["decision"],
                         comparedWith=selected["id"], measuredPages=renderer.examined - before, result=diagnosis)
            if accepted:
                book, selected = proposal, candidate
                history["remaining"] = diagnosis
    except (_BudgetExhausted, ValueError) as error:
        history["searchLimit"] = str(error)[:500]
    return book, selected, history


class _SourceRefreshConflict(ValueError):
    def __init__(self, previous, proposal, choices):
        super().__init__("DIAGRAMENGINE: Resolve the source and reviewed publication conflict with RefreshPublication before automatic review")
        self.previous = previous
        self.proposal = proposal
        self.choices = choices


def SelectSourcePublication(
    document,
    PublicationParams: _PublicationParams | None = None,
    SourceDeliveryParams: SourceDeliveryParams | None = None,
    previous=None,
    *,
    reviewed=None,
    decisions: dict | list[dict] | tuple[dict, ...] | None = None,
    channel: str | None = None,
    evidence: str | Path | None = None,
    node: str = "node",
    timeout: float = 120,
) -> dict:
    """Compare fully rendered native books and return an editable publication and review.

    The briefing objective protects opening-view readability. The trace objective
    prioritizes fewer native navigation steps to original relationships.
    Existing publications retain the saved strategy and eligible reviewed presentation on refresh.
    Supply a separately edited original with reviewed and current conflict choices with decisions.
    """
    if previous is None:
        if reviewed is not None:
            _fail("A reviewed source diagram requires a previous publication")
        if decisions is not None:
            _fail("Reconciliation decisions require a previous publication")
    settings = _DEFAULT_DELIVERY if SourceDeliveryParams is None else SourceDeliveryParams
    channel, destination = _settings(settings, channel, evidence, timeout)
    started = monotonic()
    deadline = started + timeout
    source = Open(document)
    if source["format"] != "DiagramEngine":
        _fail("Supply one native source diagram for publication review")
    protected = set()
    refresh = None
    try:
        generation_start = monotonic()
        if previous is None:
            frame = _PublicationParams() if PublicationParams is None else PublicationParams
            plan_set = (_kernel({"operation": "sourceDeliveryPlans", "document": source}, node, _remaining(deadline))
                        if settings.max_candidates > 1 else
                        {"index": _kernel({"operation": "sourceIndex", "document": source}, node, _remaining(deadline)),
                         "candidates": []})
            generation_start = monotonic()
            baseline = ComposePublication(source, frame, node=node, timeout=_remaining(deadline))
            baseline_seconds = monotonic() - generation_start
            baseline_id, strategy = "whole", "whole"
        else:
            previous = Open(previous)
            refresh = RefreshPublication(previous, source, reviewed=reviewed, PublicationParams=PublicationParams,
                                         decisions=decisions, node=node, timeout=_remaining(deadline))
            if refresh["status"] != "ready":
                prior = decisions["decisions"] if isinstance(decisions, dict) else decisions
                choices = {"format": "DiagramEnginePublicationChoices", "version": 1,
                           "inputs": refresh["choiceInputs"], "decisions": list(prior or ())}
                raise _SourceRefreshConflict(previous, refresh, choices)
            baseline = refresh["publication"]
            baseline_seconds = monotonic() - generation_start
            source = baseline["pages"][-1]  # Exact reconciled source, including accepted original edits.
            plan_set = {"index": _kernel({"operation": "sourceIndex", "document": source}, node, _remaining(deadline)),
                        "candidates": []}
            protected = {page["id"] for page in previous["pages"][:-1]}
            baseline_id = "retained-policy"
            strategy = baseline["pages"][0]["metadata"]["publicationIndex"].get(
                "sourceHierarchy", {}).get("options", {}).get("strategy", "whole")
        saved_frame = baseline["pages"][0]["metadata"]["publicationIndex"]["frame"]
        if len(baseline["pages"]) - 1 > settings.max_review_pages:
            _fail("Whole publication exceeds the rendered page budget. Increase max_review_pages or use a smaller source.")
        viewport = {name: saved_frame[name] for name in ("width", "height")}
        shell = (
            "<!doctype html><html lang=en><meta charset=utf-8>"
            '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; '
            "script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; worker-src blob:; "
            'connect-src \'none\'; base-uri \'none\'">'
            "<title>DiagramEngine source review</title>" + str(Assets()) + "<body></body></html>"
        )
        candidates, refinements, captures = [], [], []
        artifacts = {} if destination is not None else None
        remaining_ms = max(1, int(_remaining(deadline) * 1000))
        with _browser(channel, remaining_ms) as browser, _page(browser, viewport, remaining_ms, shell) as page:
            renderer = _RenderedPages(page, saved_frame, settings.max_review_pages, deadline)
            whole = _candidate(renderer, baseline, source, baseline_id, strategy)
            whole["generationSeconds"] = round(baseline_seconds, 3)
            whole["decision"] = {"baseline": True, "accepted": True}
            candidates.append(whole)
            selected, book = whole, baseline
            plans = [item for item in plan_set["candidates"] if item["strategy"] != "whole"]
            seen = {tuple(row["nativePaintSha256"] for row in whole["pages"])}
            if artifacts is not None:
                captures.append((baseline, whole))
            evaluated = []
            for alternative in plans[:settings.max_candidates - 1]:
                name = alternative["strategy"]
                try:
                    candidate_start = monotonic()
                    proposal = ComposeSourcePublication(source, alternative["plan"], frame,
                                                        node=node, timeout=_remaining(deadline))
                    generation_seconds = monotonic() - candidate_start
                    candidate = _candidate(renderer, proposal, source, name, name)
                except _BudgetExhausted as error:
                    candidates.append({"id": name, "strategy": name, "status": "budget", "reason": str(error)})
                    continue
                except ValueError as error:
                    candidates.append({"id": name, "strategy": name, "status": "refused", "reason": str(error)[:500]})
                    continue
                signatures = tuple(row["nativePaintSha256"] for row in candidate["pages"])
                if signatures in seen:
                    candidates.append({"id": name, "strategy": name, "status": "duplicate"})
                    continue
                seen.add(signatures)
                candidate["decision"] = _admission(candidate, selected, whole, objective=settings.objective)
                candidate["partition"] = alternative["plan"].get("statistics")
                candidate["generationSeconds"] = round(generation_seconds, 3)
                candidates.append(candidate)
                evaluated.append((proposal, candidate))
                if artifacts is not None:
                    captures.append((proposal, candidate))
                if candidate["decision"]["accepted"]:
                    book, selected = proposal, candidate
            needs_structure = (previous is None and settings.redesign_trials and
                               _design_diagnosis(book, selected)["class"] == "structural")
            if settings.refinement_passes and not needs_structure:
                seed_book, seed = _repair_seed(evaluated, book, selected, whole)
                repaired_book, refined = _refine(
                    renderer, seed_book, seed, source, protected, settings.refinement_passes, node, refinements,
                    objective=settings.objective,
                )
                if refined is not seed:
                    refined["decision"] = {**_admission(refined, selected, whole, local=seed is selected,
                                                          objective=settings.objective),
                                           "repairOf": seed["id"]}
                    candidates.append(refined)
                    if artifacts is not None:
                        captures.append((repaired_book, refined))
                    if refined["decision"]["accepted"]:
                        book, selected = repaired_book, refined
            before_redesign = selected
            if previous is None:
                book, selected, escalation = _redesign(
                    renderer, source, book, selected, whole, settings, node, candidates,
                    captures if artifacts is not None else None,
                )
            else:
                diagnosis = _design_diagnosis(book, selected)
                transition = book["pages"][0]["metadata"]["publicationIndex"].get("architectureReview")
                escalation = {"initial": diagnosis, "remaining": diagnosis, "trials": [],
                              "reason": transition["reason"] if transition else
                              "Refresh preserves the accepted native architecture"}
            if needs_structure and settings.refinement_passes > len(refinements):
                attempts_before = len(refinements)
                changed_architecture = selected is not before_redesign
                seed_book, seed = (book, selected) if changed_architecture else _repair_seed(
                    evaluated, book, selected, whole)
                improved, refined = _refine(renderer, seed_book, seed, source, protected,
                                           settings.refinement_passes - attempts_before, node, refinements,
                                           objective=settings.objective)
                for attempt in refinements[attempts_before:]:
                    attempt["phase"] = "after-redesign" if changed_architecture else "local-fallback"
                if refined is not seed:
                    refined["decision"] = {**_admission(refined, selected, whole, local=seed is selected,
                                                          objective=settings.objective),
                                           "repairOf": seed["id"]}
                    candidates.append(refined)
                    if artifacts is not None:
                        captures.append((improved, refined))
                    if refined["decision"]["accepted"]:
                        book, selected = improved, refined
                        escalation["remaining"] = _design_diagnosis(book, selected)
            refresh_report = None
            if refresh is not None:
                refresh_report = {key: value for key, value in refresh.items() if key != "publication"}
                if book is not baseline:
                    refresh_report["reviewReceipt"] = _kernel({
                        "operation": "finalizePublicationReview", "previous": previous,
                        "proposal": refresh, "selected": book,
                    }, node, _remaining(deadline))
            for proposal, record in captures:
                _sample(renderer, proposal, record, artifacts)
            findings = _delivery_findings(selected["summary"])
            transition = book["pages"][0]["metadata"]["publicationIndex"].get("architectureReview")
            if transition:
                findings.append({"metric": "architectureChanged", "count": 1,
                                 "message": "The source changed topology. Review the replacement publication layout."})
            review = {
                "format": "DiagramEngineSourceDeliveryReview", "version": 1, "selected": selected["id"],
                "objective": settings.objective,
                "selectionComplete": selected["summary"]["complete"], "browser": browser.version,
                "selectionStatus": "needs-review" if findings else "reviewed", "findings": findings,
                "frame": saved_frame, "structuralIndex": plan_set["index"]["statistics"],
                "screened": plan_set.get("screened", []), "structuralStrategy": plan_set.get("structuralStrategy"),
                "candidates": candidates, "refinement": refinements, "redesign": escalation,
                "uniquePageMeasurements": renderer.examined, "elapsedSeconds": round(monotonic() - started, 3),
            }
            if refresh_report is not None:
                review["refresh"] = refresh_report
    except _BudgetExhausted as error:
        _fail(str(error))
    if destination is not None:
        artifacts["review.json"] = _json_bytes(review)
        with ExitStack() as rollback:
            _mkdir(destination, rollback)
            _write_artifacts(destination, artifacts, rollback)
            rollback.pop_all()
    return {"publication": book, "review": review}
