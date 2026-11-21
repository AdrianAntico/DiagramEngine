"""Run predeclared image-only cases through installed offline reconstruction."""

import argparse
from collections import Counter
from hashlib import sha256
import json
from math import dist
from pathlib import Path
import subprocess
import sys
from time import perf_counter

from diagramengine import Inspect, Open


def _text(value):
    return " ".join(value.split())


def _relationship(source, target, direction):
    if direction == "undirected":
        source, target = sorted((source, target))
    return source, target, direction


def _counts(actual, truth):
    correct = sum((actual & truth).values())
    predicted, expected = sum(actual.values()), sum(truth.values())
    return {"correct": correct, "predicted": predicted, "expected": expected,
            "precision": round(correct / predicted, 4) if predicted else None,
            "recall": round(correct / expected, 4) if expected else None}


def _positions(document):
    by_id = {node["id"]: node["NodeParams"] for node in document["nodes"]}
    result = {}
    scale = document["metadata"]["reconstruction"].get("analysis", {}).get("native_units_per_pixel", 1)

    def world(identity):
        if identity not in result:
            params = by_id[identity]
            parent = params["parent"]
            x, y = world(parent) if parent is not None else (0, 0)
            result[identity] = (x + params["x"] / scale, y + params["y"] / scale)
        return result[identity]

    return {identity: world(identity) for identity in by_id}


def _anchors(document, surveyed, tolerance):
    actual = _positions(document)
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


def _measure(document, case):
    nodes, edges = document["nodes"], document["edges"]
    result = {"nodes": len(nodes), "edges": len(edges), "groups": sum(n["NodeParams"]["shape"] == "group" for n in nodes)}
    labels = {n["id"]: _text(n["label"]) for n in nodes}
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
            structural = Counter(_relationship(geometric.get(e["source"], ""), geometric.get(e["target"], ""),
                                                e["EdgeParams"]["direction"]) for e in edges)
            result["surveyed_relationships"] = _counts(structural, truth)
    return result


def run(output, manifest, trial_limit, time_limit):
    cases = json.loads(manifest.read_text(encoding="utf-8"))
    output.mkdir()
    reports = []
    for case in cases:
        name = case["name"]
        if not name or Path(name).name != name or name in (".", ".."):
            raise ValueError("Use distinct single-component case names")
        image = manifest.parent / case["image"]
        work = output / name
        work.mkdir()
        artifacts = work / "artifacts"
        command = [sys.executable, "-m", "diagramengine.vision", "optimize", str(image),
                   str(work / "result.json"), "--evidence", str(artifacts), "--progress", str(work / "progress.ndjson"),
                   "--max-trials", str(trial_limit), "--max-seconds", str(time_limit)]
        if case.get("normalize_lighting"):
            command.append("--normalize-lighting")
        started = perf_counter()
        receipt = {"name": name, "scope": case["scope"], "sha256": sha256(image.read_bytes()).hexdigest()}
        try:
            result = subprocess.run(command, capture_output=True, check=False, timeout=100,
                                    **({"creationflags": subprocess.CREATE_NO_WINDOW} if sys.platform == "win32" else {}))
        except subprocess.TimeoutExpired:
            receipt.update(status="timeout")
        else:
            if result.returncode:
                receipt.update(status="refused", error=result.stderr.decode("utf-8", errors="replace").strip()[-1500:])
            else:
                report = json.loads((artifacts / "report.json").read_text(encoding="utf-8"))
                initial = Inspect(Open(artifacts / "initial.diagram.json"))["document"]
                final = Inspect(Open(artifacts / "final.diagram.json"))["document"]
                def edges(document):
                    return {(e["id"], e["source"], e["target"], e["EdgeParams"]["direction"]) for e in document["edges"]}

                before, after = edges(initial), edges(final)
                same_nodes = [n["id"] for n in initial["nodes"]] == [n["id"] for n in final["nodes"]]
                receipt.update(status="editable", initial=_measure(initial, case), final=_measure(final, case),
                               existing_structure_retained=initial["id"] == final["id"] and same_nodes and before <= after,
                               added_relationships=len(after - before),
                               **{key: report[key] for key in
                                  ("initial_score", "score", "evaluated", "accepted", "issue_count", "stop_reason")})
        receipt["wall_seconds"] = round(perf_counter() - started, 3)
        reports.append(receipt)
        (output / "results.json").write_text(json.dumps(reports, indent=2, ensure_ascii=False), encoding="utf-8")
        print(json.dumps(receipt, ensure_ascii=True), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--trials", type=int, default=3)
    parser.add_argument("--seconds", type=float, default=18)
    args = parser.parse_args()
    run(args.output.resolve(), args.manifest.resolve(), args.trials, args.seconds)
