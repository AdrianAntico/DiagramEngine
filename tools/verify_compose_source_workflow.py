"""Verify pinned external Compose inputs through reviewed native publication."""

import argparse
from hashlib import sha256
import json
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

import diagramengine as de
from diagramengine.compose_source import ImportCompose


_AIRFLOW_BRANCHES = (
    "airflow-apiserver", "airflow-scheduler", "airflow-dag-processor", "airflow-worker",
    "airflow-triggerer", "airflow-init", "airflow-cli", "flower",
)
_AIRFLOW_LINKS = {(name, target): "service_healthy"
                  for name in _AIRFLOW_BRANCHES for target in ("postgres", "redis")}
_AIRFLOW_LINKS.update({(name, "airflow-init"): "service_completed_successfully"
                       for name in _AIRFLOW_BRANCHES if name not in ("airflow-init", "airflow-cli")})
_AIRFLOW_LINKS["airflow-worker", "airflow-apiserver"] = "service_healthy"
_VOTING_LINKS = {pair: "service_healthy" for pair in (
    ("vote", "redis"), ("result", "db"), ("worker", "redis"), ("worker", "db"), ("seed", "vote"),
)}
_CASES = (
    ("airflow", "Airflow 3.1.5", "airflow-3.1.5.yaml",
     "f6803ea561f2117cc362da75da04bcd88975d8c628de13b9431af1fd81d75b78", _AIRFLOW_LINKS),
    ("voting", "Docker Voting App", "example-voting-app.yml",
     "dba25c45184a07533400dfe229956fd54923810220236f4e175b7b6cce4629c3", _VOTING_LINKS),
)
_FRAME = {"width": 1440, "height": 900, "minimum_label_size": 12, "channel": "chrome"}


def evidence(document):
    nodes = {node["id"]: (node["label"], node["metadata"]) for node in document["nodes"]}
    edges = {edge["id"]: (edge["source"], edge["target"], edge["label"], edge["metadata"])
             for edge in document["edges"]}
    return nodes, edges


def validate_literal_model(document, expected):
    nodes, edges = evidence(document)
    assert {label for label, _ in nodes.values()} == {name for pair in expected for name in pair}
    links = {(nodes[source][0], nodes[target][0]): meta["declarations"][0]["condition"]
             for source, target, _, meta in edges.values()}
    assert links == expected
    assert all(not meta["unresolved_relationships"] for _, meta in nodes.values())
    for source, target, _, meta in edges.values():
        declaration, = meta["declarations"]
        assert declaration["pointer"] == f"/services/{nodes[source][0]}/depends_on/{nodes[target][0]}"
        assert type(declaration["source_line"]) is int


def refined(layered):
    channels = de.SeparateChannels(layered, [edge["id"] for edge in layered["edges"]])
    captions = de.SeparateCaptions(channels["document"], attach_to_route=True)
    return captions["document"], {"status": channels["status"], "before": channels["before"],
        "after": channels["after"], "movedCaptions": captions["moved"], "remaining": captions["remaining"]}


def render_and_select(label, original, proposed, output):
    assert evidence(original) == evidence(proposed)
    candidates = {"Initial layout": original, label: proposed}
    comparison = de.ComparePreviews(candidates, output / "comparison", **_FRAME)
    assert comparison["sameTopology"]
    before, after = comparison["candidates"]
    # Select only an improvement in the measured frame, preserving the existing minimum text size.
    text_metrics = ("clipped", "covered", "small", "distantCaptions", "lowContrast")
    route_metrics = ("obstacleContacts", "crossingPairs", "unrelatedSharedPairs", "estimatedCaptionConflicts")
    assert all(entry["text"]["occlusionSearchComplete"] and entry["routes"]["crossingSearchComplete"]
               and entry["routes"]["sharedSearchComplete"] and entry["routes"]["captionSearchComplete"]
               for entry in (before, after))
    assert all(after["text"][key] <= before["text"][key] for key in text_metrics)
    assert all(after["routes"][key] <= before["routes"][key] for key in route_metrics)
    assert after["text"]["smallestPx"] >= before["text"]["smallestPx"]
    assert (after["text"]["smallestPx"] > before["text"]["smallestPx"] or
            any(after["text"][key] < before["text"][key] for key in text_metrics) or
            any(after["routes"][key] < before["routes"][key] for key in route_metrics))
    return comparison


def deliver(document, output):
    preview = de.RenderPreview(document, output / "preview", **_FRAME, pdf=True)
    delivery = output / "delivery"
    de.ExportReviewedDiagram(document, output / "preview", delivery,
                            expected_png_sha256=preview["artifacts"]["png"]["sha256"])
    saved = de.Open(delivery / "diagram.diagram.json")
    namespace = {}
    script = delivery / "diagram.py"
    exec(compile(script.read_text(encoding="utf-8"), str(script), "exec"), namespace)
    assert not de.CompareRevisions(saved, document)
    assert not de.CompareRevisions(namespace["diagram"], document)
    with ZipFile(delivery / "diagram.pptx") as pptx:
        slide = ElementTree.fromstring(pptx.read("ppt/slides/slide1.xml"))
    shapes = [shape.find(".//{*}cNvPr").attrib for shape in slide.findall(".//{*}sp")]
    node_shapes = {shape["name"].removeprefix("DE node s:"): shape["id"] for shape in shapes
                   if shape["name"].startswith("DE node s:")}
    captions = {shape["name"].removeprefix("DE edge label s:") for shape in shapes
                if shape["name"].startswith("DE edge label s:")}
    assert set(node_shapes) == {node["id"] for node in document["nodes"]}
    assert captions == {edge["id"] for edge in document["edges"] if edge["label"]}
    attached = slide.findall(".//{*}cxnSp")
    links = {}
    for connector in attached:
        identity = connector.find(".//{*}cNvPr").get("name").removeprefix("DE edge s:")
        links[identity] = (connector.find(".//{*}stCxn").get("id"), connector.find(".//{*}endCxn").get("id"))
    assert len(attached) == len(document["edges"])
    assert links == {edge["id"]: (node_shapes[edge["source"]], node_shapes[edge["target"]])
                     for edge in document["edges"]}
    return {"pngSha256": preview["artifacts"]["png"]["sha256"], "nativeSha256": preview["nativeSha256"],
            "officeAttachments": len(attached), "editableNodes": len(document["nodes"]), "text": preview["text"]}


def verify(source, output):
    output.mkdir()
    receipt = {}
    for key, label, filename, digest, expected in _CASES:
        path = source / filename
        assert sha256(path.read_bytes()).hexdigest() == digest
        case = output / key
        case.mkdir()
        diagram = ImportCompose(path, title=f"{label} | declared service prerequisites")
        validate_literal_model(diagram, expected)
        de.Save(diagram, case / "source.diagram.json")
        original = de.Arrange(diagram)
        proposed, updates = refined(original)
        comparison = render_and_select("Channel and caption refinement", original, proposed, case)
        assert updates["after"]["sharedPairs"] < updates["before"]["sharedPairs"]
        receipt[key] = {"sourceSha256": digest, "services": len(diagram["nodes"]), "relationships": len(expected),
                        "refinement": updates, "rendered": comparison["candidates"], "delivery": deliver(proposed, case)}
        if key == "airflow":
            worker = next(node["id"] for node in diagram["nodes"] if node["label"] == "airflow-worker")
            focused = de.DependencyView(diagram, [e["id"] for e in diagram["edges"]], [worker],
                id="airflow-worker-source-view", title="Airflow worker startup | declared prerequisites",
                direction="prerequisites", prerequisite_end="target")["document"]
            assert len(focused["nodes"]) == 5 and len(focused["edges"]) == 9
            root_nodes, root_edges = evidence(diagram)
            focus_nodes, focus_edges = evidence(focused)
            assert all(root_nodes[identity] == value for identity, value in focus_nodes.items())
            assert all(root_edges[identity] == value for identity, value in focus_edges.items())
            view = output / "airflow-worker"
            view.mkdir()
            published = de.ArrangeForFrame(focused, _FRAME["width"], _FRAME["height"], reflow=True)
            compared = render_and_select("Frame reflow", de.Arrange(focused), published, view)
            receipt["airflow-worker"] = {"rendered": compared["candidates"], "delivery": deliver(published, view)}

    receipt["humanDiagramEdits"] = 0
    (output / "receipt.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({case: {"nodes": record["delivery"]["editableNodes"],
                             "attachments": record["delivery"]["officeAttachments"],
                             "smallestPx": record["delivery"]["text"]["smallestPx"]}
                      for case, record in receipt.items() if isinstance(record, dict)}, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    verify(args.source.resolve(), args.output.resolve())
