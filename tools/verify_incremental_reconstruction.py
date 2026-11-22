"""Run frozen image-only cases through deterministic or local-AI reconstruction."""

import argparse
from collections import Counter
from hashlib import sha256
from importlib import metadata
import json
from math import dist, sqrt
from pathlib import Path
import subprocess
import sys
from time import perf_counter

import diagramengine
from diagramengine import Inspect, Open


def _text(value):
    return " ".join(value.split())


def _relationship(source, target, direction):
    if direction in ("undirected", "bidirectional"):
        source, target = sorted((source, target))
    return source, target, direction


def _counts(actual, truth):
    correct = sum((actual & truth).values())
    predicted, expected = sum(actual.values()), sum(truth.values())
    return {"correct": correct, "predicted": predicted, "expected": expected,
            "precision": round(correct / predicted, 4) if predicted else None,
            "recall": round(correct / expected, 4) if expected else None}


def _bounds(document):
    by_id = {node["id"]: node["NodeParams"] for node in document["nodes"]}
    result = {}
    scale = document["metadata"]["reconstruction"].get("analysis", {}).get("native_units_per_pixel", 1)

    def world(identity):
        if identity not in result:
            params = by_id[identity]
            parent = params["parent"]
            x, y = world(parent)[:2] if parent is not None else (0, 0)
            left, top = x + params["x"] / scale, y + params["y"] / scale
            result[identity] = (left, top, left + params["width"] / scale, top + params["height"] / scale)
        return result[identity]

    return {identity: world(identity) for identity in by_id}


def _anchors(document, surveyed, tolerance):
    actual = {identity: box[:2] for identity, box in _bounds(document).items()}
    candidates = sorted((distance, index, label, identity)
                        for index, (identity, xy) in enumerate(actual.items())
                        for label, position in surveyed.items()
                        if (distance := dist(xy, position)) <= tolerance)
    used, matched = set(), {}
    for distance, _, label, identity in candidates:
        if identity not in matched and label not in used:
            used.add(label)
            matched[identity] = (label, distance)
    return actual, matched


def _overlap(left, right):
    x = max(0, min(left[2], right[2]) - max(left[0], right[0]))
    y = max(0, min(left[3], right[3]) - max(left[1], right[1]))
    area = (left[2] - left[0]) * (left[3] - left[1]) + (right[2] - right[0]) * (right[3] - right[1])
    return x * y / (area - x * y)


def _match_geometry(actual, surveyed, minimum_overlap):
    """Match as many eligible boxes as possible, trying the best overlaps first."""
    choices = {
        node_id: [truth_id for overlap, truth_id in sorted(
            ((_overlap(box, reference["bounds"]), truth_id) for truth_id, reference in surveyed.items()),
            key=lambda pair: (-pair[0], pair[1])) if overlap >= minimum_overlap]
        for node_id, box in actual.items()
    }
    assigned = {}

    def place(node_id, visited):
        for target in choices[node_id]:
            if target not in visited:
                visited.add(target)
                if target not in assigned or place(assigned[target], visited):
                    assigned[target] = node_id
                    return True
        return False

    for node_id in sorted(choices, key=lambda key: len(choices[key])):
        place(node_id, set())
    return {node_id: truth_id for truth_id, node_id in assigned.items()}


def _interval(correct, total):
    if total == 0:
        return None
    proportion, z = correct / total, 1.96
    middle = proportion + z * z / (2 * total)
    spread = z * sqrt(proportion * (1 - proportion) / total + z * z / (4 * total * total))
    scale = 1 + z * z / total
    return [round(max(0, (middle - spread) / scale), 4), round(min(1, (middle + spread) / scale), 4)]


def _link_accuracy(actual, expected, ambiguous=()):
    unresolved = {tuple(sorted(pair)) for pair in ambiguous}
    scored = [edge for edge in actual if tuple(sorted(edge[:2])) not in unresolved]
    endpoints = _counts(Counter(tuple(sorted(edge[:2])) for edge in scored),
                        Counter(tuple(sorted(edge[:2])) for edge in expected))
    links = _counts(Counter(_relationship(*edge) for edge in scored), Counter(_relationship(*edge) for edge in expected))
    links.update(precision_wilson_95=_interval(links["correct"], links["predicted"]),
                 recall_wilson_95=_interval(links["correct"], links["expected"]))
    return {
        "endpoints": endpoints,
        "relationships_with_direction": links,
        "ambiguous_predictions": len(actual) - len(scored),
        "direction_given_matched_pair": {
            "correct": links["correct"], "compared": endpoints["correct"],
            "accuracy": round(links["correct"] / endpoints["correct"], 4) if endpoints["correct"] else None,
        },
    }


def _structure_measure(document, truth):
    surveyed = {node["id"]: node for node in truth["nodes"]}
    boxes = _bounds(document)
    matched = _match_geometry(boxes, surveyed, truth.get("minimum_iou", .35))
    native = {node["id"]: node for node in document["nodes"]}
    labels = [(native[identity]["label"], surveyed[target]["label"]) for identity, target in matched.items()
              if "label" in surveyed[target]]
    shapes = [(native[identity]["NodeParams"]["shape"], surveyed[target]["shape"]) for identity, target in matched.items()
              if "shape" in surveyed[target]]
    boxes_iou = [_overlap(boxes[identity], surveyed[target]["bounds"]) for identity, target in matched.items()]
    assessment = {
        "nodes": _counts(Counter(matched.values()) + Counter({None: len(boxes) - len(matched)}), Counter(surveyed.keys())),
        "mean_matched_box_iou": round(sum(boxes_iou) / len(boxes_iou), 4) if boxes_iou else None,
        "exact_text_in_matches": {
            "correct": sum(_text(actual) == _text(expected) for actual, expected in labels),
            "compared": len(labels),
            "annotated": sum("label" in node for node in surveyed.values()),
        },
        "exact_shape_classes_in_matches": {"correct": sum(actual == expected for actual, expected in shapes),
                                          "compared": len(shapes)},
        "matched_native_ids": {target: identity for identity, target in matched.items()},
    }
    if "relationships" in truth:
        actual = [(matched.get(edge["source"], ""), matched.get(edge["target"], ""), edge["EdgeParams"]["direction"])
                  for edge in document["edges"]]
        assessment.update(_link_accuracy(actual, truth["relationships"], truth.get("ambiguous_endpoint_pairs", ())))
        if "connector_captions" in truth:
            seen = Counter((*_relationship(*relation), _text(edge["label"]))
                           for edge, relation in zip(document["edges"], actual, strict=True)
                           if _text(edge["label"]))
            expected = Counter((*_relationship(source, target, direction), _text(label))
                               for source, target, direction, label in truth["connector_captions"])
            assessment["connector_caption_ownership"] = _counts(seen, expected)
    if truth.get("grouping_annotated"):
        groups = Counter(matched.get(identity, "") for identity, node in native.items() if node["NodeParams"]["shape"] == "group")
        memberships = Counter((matched.get(identity, ""), matched.get(node["NodeParams"]["parent"], ""))
                              for identity, node in native.items() if node["NodeParams"]["parent"] is not None)
        assessment["groups"] = _counts(groups, Counter(identity for identity, node in surveyed.items() if node.get("shape") == "group"))
        assessment["memberships"] = _counts(memberships, Counter((identity, node["parent"]) for identity, node in surveyed.items()
                                                                 if node.get("parent") is not None))
    return assessment


def _measure(document, case):
    nodes, edges = document["nodes"], document["edges"]
    result = {"nodes": len(nodes), "edges": len(edges), "groups": sum(n["NodeParams"]["shape"] == "group" for n in nodes)}
    labels = {n["id"]: _text(n["label"]) for n in nodes}
    if "truth" in case:
        result["image_truth"] = _structure_measure(document, case["truth"])
    if "anchors" in case:
        actual, matched = _anchors(document, case["anchors"], case.get("anchor_tolerance_px", 14))
        result["surveyed_regions"] = _counts(Counter(label for label, _ in matched.values()) +
                                              Counter({None:len(actual)-len(matched)}), Counter(case["anchors"].keys()))
        result["mean_anchor_error_px"] = (round(sum(distance for _, distance in matched.values()) / len(matched), 3)
                                           if matched else None)
    if "labels" in case:
        result["exact_labels"] = _counts(Counter(labels.values()), Counter(map(_text, case["labels"])))
    if "relationships" in case:
        actual = Counter(_relationship(labels[e["source"]], labels[e["target"]], e["EdgeParams"]["direction"])
                         for e in edges)
        truth = Counter(_relationship(*triple) for triple in case["relationships"])
        result["exact_labeled_relationships"] = _counts(actual, truth)
        if "anchors" in case:
            geometric = {identity: label for identity, (label, _) in matched.items()}
            structural = [(geometric.get(edge["source"], ""), geometric.get(edge["target"], ""),
                           edge["EdgeParams"]["direction"]) for edge in edges]
            topology = _link_accuracy(structural, case["relationships"])
            result["surveyed_topology"] = topology
            result["surveyed_relationships"] = {key: value for key, value in topology["relationships_with_direction"].items()
                                               if not key.endswith("_95")}
    return result


def _scored_preservation(initial, final, initial_truth, final_truth, truth):
    first_ids = initial_truth["matched_native_ids"]
    last_ids = final_truth["matched_native_ids"]

    def verified(before, after):
        return {"expected": len(before), "retained": len(before & after)}

    result = {"truth_matched_node_ids": verified(set(first_ids.items()), set(last_ids.items()))}
    if "relationships" not in truth:
        return result
    ambiguous = {tuple(sorted(pair)) for pair in truth.get("ambiguous_endpoint_pairs", ())}

    # Match up to the annotated multiplicity. An extra prediction of the same
    # endpoints is not an additional previously verified relationship.
    def exact_edges(document, matched, *, limit):
        remaining = Counter(_relationship(*row) for row in truth["relationships"]
                            if tuple(sorted(row[:2])) not in ambiguous)
        by_id = {identity: target for target, identity in matched.items()}
        for edge in document["edges"]:
            params = edge["EdgeParams"]
            source, target, direction = edge["source"], edge["target"], params["direction"]
            relation = _relationship(by_id.get(source, ""), by_id.get(target, ""), direction)
            if remaining[relation] > 0:
                if limit:
                    remaining[relation] -= 1
                yield (edge["id"], source, target, direction, params["source_port"], params["target_port"])

    before = set(exact_edges(initial, first_ids, limit=True))
    after = set(exact_edges(final, last_ids, limit=False))
    result["truth_matched_relationship_ids_and_attachments"] = verified(before, after)
    return result


def _visual_measure(reference, rendered):
    if not rendered.is_file():
        return None
    from PIL import Image, ImageChops, ImageFilter, ImageOps, ImageStat

    with Image.open(reference) as source, Image.open(rendered) as output:
        original = ImageOps.exif_transpose(source).convert("RGB")
        result = output.convert("RGB")
    width, height = original.size
    if result.size != original.size or min(original.size) < 3 or width * height > 4_000_000:
        return None

    def outline(image):
        return (image.convert("L").filter(ImageFilter.FIND_EDGES)
                .crop((1, 1, width - 1, height - 1)).point(lambda value: 255 if value >= 36 else 0))

    expected, actual = outline(original), outline(result)
    actual_count, expected_count = actual.histogram()[255], expected.histogram()[255]
    precision = ImageChops.multiply(actual, expected.filter(ImageFilter.MaxFilter(3))).histogram()[255]
    recall = ImageChops.multiply(expected, actual.filter(ImageFilter.MaxFilter(3))).histogram()[255]
    return {
        "rgb_mae": round(sum(ImageStat.Stat(ImageChops.difference(original, result)).mean) / (3 * 255), 6),
        "edge_precision_within_one_pixel": round(precision / actual_count, 4) if actual_count else None,
        "edge_recall_within_one_pixel": round(recall / expected_count, 4) if expected_count else None,
    }


def _worker_peak(process):
    if sys.platform != "win32" or not hasattr(process, "_handle"):
        return None
    import ctypes
    from ctypes import wintypes

    class Counters(ctypes.Structure):
        _fields_ = [("size", wintypes.DWORD), ("page_faults", wintypes.DWORD),
                    ("peak_working_set", ctypes.c_size_t), ("other_sizes", ctypes.c_size_t * 7)]

    read = ctypes.WinDLL("psapi", use_last_error=True).GetProcessMemoryInfo
    read.argtypes = [wintypes.HANDLE, ctypes.POINTER(Counters), wintypes.DWORD]
    counters = Counters(ctypes.sizeof(Counters))
    if read(int(process._handle), ctypes.byref(counters), counters.size):
        return counters.peak_working_set
    return None


def _run_worker(command, work):
    flags = {"creationflags": subprocess.CREATE_NO_WINDOW} if sys.platform == "win32" else {}
    # Diagnostic files keep a descendant process holding stdout open from delaying the timeout.
    with (work / "stdout.log").open("wb") as out, (work / "stderr.log").open("wb") as err:
        with subprocess.Popen(command, stdout=out, stderr=err, **flags) as process:
            try:
                exit_code = process.wait(timeout=100)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
                exit_code = None
            return exit_code, _worker_peak(process)


def _ai_evidence(report, model, critique, strategy):
    advice = report.get("ai") or {}
    phases = advice.get("phases", [])
    return {
        "requested_model": model,
        "requested_strategy": strategy,
        "requested_mode": "source_and_render_critique" if critique else "source_vision",
        "status": advice.get("status", "no_receipt"),
        "fallback": advice.get("fallback"),
        "episodes": advice.get("episodes"),
        "calls": advice.get("calls"),
        "routing": advice.get("routing", []),
        "phases": phases,
        "observed_models": sorted({phase["model"] for phase in phases
                                   if phase.get("provider") == "ollama" and phase.get("local") is True
                                   and phase.get("model") == model}),
        "advisory_seconds": report.get("phase_seconds", {}).get("local_ai"),
        "native_trials": [
            {"iteration": row["iteration"], "kind": row["action"]["kind"], "target": row["action"]["target"],
             "accepted": row["accepted"], "reason": row["reason"], "rendered_sha256": row["rendered_sha256"],
             "model_reordered": row.get("model_reordered", False)}
            for row in report.get("trajectory", ())
        ],
    }


def run(output, manifest, trial_limit, time_limit, *, inputs=None, selected=(), revision=None,
        ai_model=None, ai_critique=False, ai_strategy="rank"):
    if ai_critique and not ai_model:
        raise ValueError("Render critique requires an explicit local model")
    manifest_bytes = manifest.read_bytes()
    cases = json.loads(manifest_bytes)
    names = [case["name"] for case in cases]
    if len(names) != len(set(names)) or set(selected) - set(names):
        raise ValueError("Use distinct known case names")
    if selected:
        cases = [case for case in cases if case["name"] in selected]
    repository = Path(__file__).resolve().parents[1]
    output.mkdir()
    (output / "manifest.json").write_bytes(manifest_bytes)
    package = Path(diagramengine.__file__).resolve().parent
    module_hashes = {name.name: sha256(name.read_bytes()).hexdigest()
                     for name in sorted(package.glob("*reconstruction*.py"))}
    (output / "environment.json").write_text(json.dumps({
        "declared_revision": revision, "package_version": metadata.version("diagramengine"),
        "installed_module_sha256": module_hashes, "manifest_sha256": sha256(manifest_bytes).hexdigest(),
        "trial_limit": trial_limit, "time_limit": time_limit, "selected_cases": list(selected), "python": sys.version,
        "requested_ai_model": ai_model, "requested_ai_critique": ai_critique, "requested_ai_strategy": ai_strategy,
    }, indent=2), encoding="utf8")
    reports = []
    for case in cases:
        name = case["name"]
        if not name or Path(name).name != name or name in (".", ".."):
            raise ValueError("Use distinct single-component case names")
        root = {"repository": repository, "external": inputs, "manifest": manifest.parent}[case.get("image_root", "manifest")]
        image = root / case["image"] if root is not None else None
        work = output / name
        work.mkdir()
        receipt = {"name": name, "scope": case["scope"]}
        if image is None or not image.is_file():
            receipt.update(status="missing_input")
            reports.append(receipt)
            _write_results(output, reports)
            continue
        digest = sha256(image.read_bytes()).hexdigest()
        receipt["sha256"] = digest
        if case.get("sha256", digest) != digest:
            receipt.update(status="input_hash_mismatch")
            reports.append(receipt)
            _write_results(output, reports)
            continue
        artifacts = work / "artifacts"
        command = [sys.executable, "-m", "diagramengine.vision", "optimize", str(image),
                   str(work / "result.json"), "--evidence", str(artifacts), "--progress", str(work / "progress.ndjson"),
                   "--max-trials", str(trial_limit), "--max-seconds", str(time_limit)]
        if case.get("normalize_lighting"):
            command.append("--normalize-lighting")
        if ai_model:
            command.extend(["--ai-model", ai_model, "--ai-strategy", ai_strategy])
        if ai_critique:
            command.append("--ai-critique")
        started = perf_counter()
        returncode, worker_peak = _run_worker(command, work)
        receipt.update(wall_seconds=round(perf_counter() - started, 3), worker_peak_working_set_bytes=worker_peak)
        if returncode is None:
            receipt.update(status="timeout")
        elif returncode:
            reason = (work / "stderr.log").read_text(encoding="utf-8", errors="replace").strip()[-1500:]
            status = "refused" if (artifacts / "refusal.json").is_file() else "worker_failed"
            receipt.update(status=status, error=reason)
        else:
            report = json.loads((artifacts / "report.json").read_text(encoding="utf-8"))
            if report["reference"]["sha256"] != digest or sha256(image.read_bytes()).hexdigest() != digest:
                receipt.update(status="input_changed_during_run")
                reports.append(receipt)
                _write_results(output, reports)
                continue
            initial = Inspect(Open(artifacts / "initial.diagram.json"))["document"]
            final = Inspect(Open(artifacts / "final.diagram.json"))["document"]

            def edges(document):
                return {(e["id"], e["source"], e["target"], e["EdgeParams"]["direction"]) for e in document["edges"]}

            before, after = edges(initial), edges(final)
            initial_ids = {n["id"] for n in initial["nodes"]}
            final_ids = {n["id"] for n in final["nodes"]}
            measured_initial, measured_final = _measure(initial, case), _measure(final, case)
            if "truth" in case:
                receipt["scored_preservation"] = _scored_preservation(
                    initial, final, measured_initial["image_truth"], measured_final["image_truth"], case["truth"],
                )
            phases = report.get("phase_seconds", {})
            if "observe_source" in phases and "compile" in phases:
                receipt["first_draft_engine_seconds"] = round(phases["observe_source"] + phases["compile"], 3)
            receipt.update(status="editable", initial=measured_initial, final=measured_final,
                           visual={"initial": _visual_measure(image, artifacts / "initial.png"),
                                   "final": _visual_measure(image, artifacts / "final.png")},
                           existing_structure_retained=initial["id"] == final["id"] and initial_ids <= final_ids and before <= after,
                           retained_node_ids=len(initial_ids & final_ids),
                           retained_exact_relationships=len(before & after), added_relationships=len(after - before),
                           rejected=report["evaluated"] - report["accepted"],
                           engine_elapsed_seconds=report["elapsed_seconds"],
                           **{key: report[key] for key in
                              ("initial_score", "score", "evaluated", "accepted", "issue_count", "stop_reason")})
            if ai_model:
                receipt["ai"] = _ai_evidence(report, ai_model, ai_critique, ai_strategy)
        reports.append(receipt)
        _write_results(output, reports)


def _write_results(output, reports):
    (output / "results.json").write_text(json.dumps(reports, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(reports[-1], ensure_ascii=True), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--trials", type=int, default=3)
    parser.add_argument("--seconds", type=float, default=18)
    parser.add_argument("--inputs", type=Path, help="Folder containing optional external raster witnesses")
    parser.add_argument("--case", action="append", default=[], help="Run only the named case. Repeat to select more cases")
    parser.add_argument("--revision", help="Git revision used to build the installed package")
    parser.add_argument("--ai-model", help="Explicit installed local model for comparing source-vision runs")
    parser.add_argument("--ai-critique", action="store_true", help="Include the current native render in local advice")
    parser.add_argument("--ai-strategy", choices=["rank", "hybrid"], default="rank",
                        help="Rank initial repairs, or yield to source-confirmed links before optional advice")
    args = parser.parse_args()
    if args.ai_critique and not args.ai_model:
        parser.error("--ai-critique requires --ai-model")
    run(args.output.resolve(), args.manifest.resolve(), args.trials, args.seconds, inputs=args.inputs,
        selected=args.case, revision=args.revision, ai_model=args.ai_model, ai_critique=args.ai_critique,
        ai_strategy=args.ai_strategy)
