"""Verify review and source reconciliation on two real DiagramEngine source revisions."""
from __future__ import annotations

import argparse
from copy import deepcopy
from hashlib import sha256
import json
import math
from pathlib import Path
import runpy

from diagramengine import Code, CompareRevisions, Diagram, Node, NodeParams, NodeStyleParams, Open, ReconcileRevisions, Save, Update


BASE_SOURCE = "71ff4c364f2b14d5c9763f18fbfb285e4e4d3593"
INCOMING_SOURCE = "0f054f38c635829e17dd9fef7f2e7554b72fd787"
FOLLOWUP_SOURCE = "8d0442966e54602e4c4b4efc5ff08887d952f398"
KERNEL = "module:js:kernel.js"
NATIVE_IMPORT = "import:js:kernel.js:js:slide-layout.js"
PRECISION = {"zero": -0.0, "sample": math.nextafter(1.0, 2.0), "references": [1, "1"]}


def get_record(document, collection, identity):
    return next(record for record in document[collection]
                if type(record["id"]) is type(identity) and record["id"] == identity)


def move_kernel(document, x):
    geometry = get_record(document, "nodes", KERNEL)["NodeParams"]
    return Update(document, KERNEL, NodeParams=NodeParams(**(geometry | {"x": x})))


def review_revision(document, x):
    node = get_record(document, "nodes", KERNEL)
    reviewed = Update(document, KERNEL, NodeParams=NodeParams(**(node["NodeParams"] | {"x": x})),
                      NodeStyleParams=NodeStyleParams(**(node["NodeStyleParams"] | {"fill": "#f7eac6"})))
    group = get_record(document, "nodes", "dir:js")
    return Update(reviewed, group["id"], metadata=group["metadata"] | {"witness_values": PRECISION})


def check_precision(document):
    values = get_record(document, "nodes", "dir:js")["metadata"]["witness_values"]
    assert math.copysign(1.0, values["zero"]) == -1.0
    assert values["sample"].hex() == PRECISION["sample"].hex()
    assert type(values["references"][0]) is int and type(values["references"][1]) is str
    assert values == PRECISION


def check_typed_id_removal():
    both = Diagram([Node(1, "Integer identity"), Node("1", "String identity")], id="typed-revisions")
    incoming = Update(both, remove_nodes=["1"])
    records = CompareRevisions(both, incoming)
    assert [(change["kind"], change["change"], change["id"]) for change in records] == [
        ("nodes", "removed", "1")
    ]
    reviewed = Update(both, 1, label="Reviewed integer identity")
    parsed = ReconcileRevisions(both, reviewed, incoming)
    assert parsed["status"] == "ready"
    assert [(node["id"], node["label"]) for node in parsed["document"]["nodes"]] == [
        (1, "Reviewed integer identity")
    ]
    assert type(parsed["document"]["nodes"][0]["id"]) is int


def verify_source_annotations(repo, output, build):
    """Carry reviewed annotations and sibling order through two real source updates."""
    output.mkdir()
    commits = BASE_SOURCE, INCOMING_SOURCE, FOLLOWUP_SOURCE
    sources = [build(repo, commit) for commit in commits]
    counts = [(len(doc["nodes"]), len(doc["edges"])) for doc in sources]
    assert counts == [(41, 84), (41, 85), (54, 117)]
    assert len({get_record(doc, "nodes", KERNEL)["metadata"]["git_blob"] for doc in sources}) == len(commits)
    review = {"scope": "Review the native operation boundary", "base_commit": commits[0]}

    def review_group_order(doc):
        assert [node["id"] for node in doc["nodes"][1:3]] == ["dir:js", "dir:studio"]
        doc["nodes"][1:3] = doc["nodes"][1:3][::-1]
        return doc

    agreed = Update(sources[0], metadata=sources[0]["metadata"] | {"architecture_review": review})
    kernel = get_record(agreed, "nodes", KERNEL)
    agreed = Update(agreed, KERNEL, metadata=kernel["metadata"] | {"verified_values": PRECISION})
    agreed = review_group_order(agreed)
    receipts = []
    for step, (base, incoming) in enumerate(zip(sources, sources[1:]), 1):
        paths = {}
        for name, value in (("base", base), ("reviewed", agreed), ("incoming", incoming)):
            paths[name] = output / f"refresh-{step}-{name}.diagram.json"
            Save(value, paths[name])
        originals = {name: sha256(path.read_bytes()).hexdigest() for name, path in paths.items()}
        reply = ReconcileRevisions(paths["base"], paths["reviewed"], paths["incoming"])
        assert reply["status"] == "ready", reply["conflict"]
        actual = reply["document"]
        expected = Update(incoming, metadata=incoming["metadata"] | {"architecture_review": review})
        source_kernel = get_record(incoming, "nodes", KERNEL)
        expected = review_group_order(Update(expected, KERNEL,
                                             metadata=source_kernel["metadata"] | {"verified_values": PRECISION}))
        assert CompareRevisions(actual, expected) == []
        assert actual["edges"] == incoming["edges"]
        assert {name: sha256(path.read_bytes()).hexdigest() for name, path in paths.items()} == originals
        saved = output / f"refresh-{step}-accepted.diagram.json"
        Save(actual, saved)
        agreed = Open(saved)
        precision = get_record(agreed, "nodes", KERNEL)["metadata"]["verified_values"]
        assert math.copysign(1.0, precision["zero"]) == -1.0
        assert precision["sample"].hex() == PRECISION["sample"].hex()
        assert type(precision["references"][0]) is int and precision["references"][1] == "1"
        receipts.append({
            "source_commit": incoming["metadata"]["source_commit"],
            "source_tree": incoming["metadata"]["source_tree"],
            "nodes": len(agreed["nodes"]), "links": len(agreed["edges"]),
            "input_sha256": originals,
            "accepted_sha256": sha256(saved.read_bytes()).hexdigest(),
            "review_changes_preserved": len(reply["changes"]),
            "reviewed_groups": [node["id"] for node in agreed["nodes"][1:3]],
        })
    latest = sources[-1]
    competing = Update(latest, metadata=latest["metadata"] | {"architecture_review": {"scope": "Competing review"}})
    refused = ReconcileRevisions(sources[-2], Open(output / "refresh-1-accepted.diagram.json"), competing)
    assert refused["status"] == "conflict" and refused["document"] is None and refused["changes"] == []
    assert 'metadata key "architecture_review"' in refused["conflict"]["message"]
    rebuilt = {}
    exec(Code(agreed), rebuilt)
    assert CompareRevisions(agreed, rebuilt["diagram"]) == []
    summary = json.dumps({"source_versions": commits, "refreshes": receipts, "refusal": refused["conflict"]},
                         indent=2) + "\n"
    (output / "results.json").write_text(summary, encoding="utf-8")
    print(summary, end="")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("evidence", type=Path, help="New output directory outside the source checkout")
    parser.add_argument("--repo", type=Path, default=Path(__file__).resolve().parents[1],
                        help="DiagramEngine checkout containing the pinned source commits")
    parser.add_argument("--source-annotations", action="store_true",
                        help="Replay review metadata across three production source revisions")
    args = parser.parse_args()
    builder = Path(__file__).resolve().parents[1] / "examples" / "production-module-dependencies.py"
    build = runpy.run_path(str(builder))["build_dependency_diagram"]
    if args.source_annotations:
        verify_source_annotations(args.repo, args.evidence, build)
        return

    base = build(args.repo, BASE_SOURCE)
    incoming = build(args.repo, INCOMING_SOURCE)
    assert len(base["nodes"]) == len(incoming["nodes"]) == 41
    assert len(base["edges"]) == 84 and len(incoming["edges"]) == 85
    assert base["metadata"]["source_commit"] == BASE_SOURCE
    assert incoming["metadata"]["source_commit"] == INCOMING_SOURCE
    before_inputs = deepcopy((base, incoming))
    original_x = get_record(base, "nodes", KERNEL)["NodeParams"]["x"]
    reviewed = review_revision(base, original_x + 11)
    args.evidence.mkdir()
    documents = {"base": base, "incoming": incoming, "reviewed": reviewed}
    paths = {name: args.evidence / f"{name}.diagram.json" for name in documents}
    for name, document in documents.items():
        Save(document, paths[name])
        assert Open(paths[name]) == document
    hashes = {name: sha256(path.read_bytes()).hexdigest() for name, path in paths.items()}

    source_changes = CompareRevisions(paths["base"], paths["incoming"])
    addition, = [change for change in source_changes if change["change"] == "added"]
    assert addition["kind"] == "edges" and addition["id"] == NATIVE_IMPORT
    assert addition["after"] == get_record(incoming, "edges", NATIVE_IMPORT)
    assert addition["after"]["metadata"]["declarations"]
    reverse_changes = CompareRevisions(incoming, base)
    removal, = [change for change in reverse_changes if change["change"] == "removed"]
    assert removal["kind"] == "edges" and removal["id"] == NATIVE_IMPORT
    assert removal["before"] == addition["after"] and removal["after"] is None

    ready = ReconcileRevisions(paths["base"], paths["reviewed"], paths["incoming"])
    assert ready["status"] == "ready" and ready["conflict"] is None
    expected = review_revision(incoming, original_x + 11)
    assert ready["document"] == expected
    assert ready["document"]["edges"] == incoming["edges"]
    assert ready["document"]["metadata"] == incoming["metadata"]
    assert ready["changes"] == CompareRevisions(incoming, expected)
    assert {tuple(change["path"]) for change in ready["changes"]} == {
        ("NodeParams", "x"), ("NodeStyleParams", "fill"), ("metadata",)
    }
    check_precision(ready["document"])
    already_present = ReconcileRevisions(base, reviewed, expected)
    assert already_present["status"] == "ready" and already_present["changes"] == []
    assert already_present["document"] == expected

    # This third variant is a deliberate conflicting edit, separate from the real source revision.
    competing = move_kernel(incoming, original_x + 23)
    refusal = ReconcileRevisions(base, reviewed, competing)
    assert refusal["status"] == "conflict" and refusal["document"] is None and refusal["changes"] == []
    conflict = refusal["conflict"]
    assert conflict["reason"] == "overlapping_edit" and conflict["incoming"] == original_x + 23
    assert conflict["incoming_present"] and conflict["operation"]["id"] == KERNEL
    assert conflict["operation"]["path"] == ["NodeParams", "x"]
    assert conflict["operation"]["before"] == original_x and conflict["operation"]["after"] == original_x + 11
    check_typed_id_removal()

    assert (base, incoming) == before_inputs
    assert {name: sha256(path.read_bytes()).hexdigest() for name, path in paths.items()} == hashes
    saved = args.evidence / "reconciled.diagram.json"
    Save(ready["document"], saved)
    hashes["reconciled"] = sha256(saved.read_bytes()).hexdigest()
    reopened = Open(saved)
    check_precision(reopened)
    assert reopened == ready["document"]
    source = Code(reopened, "python")
    (args.evidence / "reconciled.py").write_text(source, encoding="utf-8")
    namespace = {}
    exec(source, namespace)
    rebuilt = namespace["diagram"]
    check_precision(rebuilt)
    assert rebuilt == reopened

    result = {
        "sourceRevisions": [{"commit": document["metadata"]["source_commit"],
                            "tree": document["metadata"]["source_tree"],
                            "moduleCount": len(document["nodes"]) - 3,
                            "connectionCount": len(document["edges"])} for document in (base, incoming)],
        "addedNativeConnection": addition,
        "reviewedChanges": ready["changes"],
        "convergentReplay": already_present["status"],
        "competingGeometry": conflict,
        "typedIdRemoval": True,
        "fullCodeReconstruction": True,
        "archiveHashes": hashes,
    }
    receipt = json.dumps(result, indent=2) + "\n"
    (args.evidence / "results.json").write_text(receipt, encoding="utf-8")
    print(receipt, end="")


if __name__ == "__main__":
    main()
