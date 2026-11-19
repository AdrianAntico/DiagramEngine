"""Compare actual source-bound R package caption layouts and keep the review evidence."""

import argparse
import json
from pathlib import Path

from diagramengine import (
    ArrangeForFrame, ComparePreviews, EdgeParams, EdgeStyleParams, Open, ReviewRoutes, Save, SeparateCaptions, Update,
)


def verify(source, output):
    original = Open(source)
    assert len(original["edges"]) == 10
    output.mkdir()
    centered = original
    choices = []
    for edge in original["edges"]:
        if not edge["label"]:
            continue
        choices.append(edge["id"])
        centered = Update(centered, edge["id"], kind="edge",
                          EdgeParams=EdgeParams(**{**edge["EdgeParams"], "label_offset_x": 0, "label_offset_y": 0}),
                          EdgeStyleParams=EdgeStyleParams(**{**edge["EdgeStyleParams"], "font_size": 14}))
    proposal = SeparateCaptions(centered, choices)
    refined = proposal["document"]
    assert proposal["moved"] and proposal["remaining"] == 0 and proposal["routeReviewComplete"]
    assert ReviewRoutes(original)["routes"] == ReviewRoutes(centered)["routes"] == ReviewRoutes(refined)["routes"]
    assert original["nodes"] == refined["nodes"] and original["metadata"] == refined["metadata"]
    for before, after in zip(original["edges"], refined["edges"], strict=True):
        assert {**after, "EdgeParams": before["EdgeParams"], "EdgeStyleParams": before["EdgeStyleParams"]} == before
        assert {**after["EdgeParams"], "label_offset_x": before["EdgeParams"]["label_offset_x"],
                "label_offset_y": before["EdgeParams"]["label_offset_y"]} == before["EdgeParams"]
    reflow = ArrangeForFrame(centered, width=1600, height=900, reflow=True, minimum_font_size=18, timeout=35)
    def relationship_evidence(document):
        return {edge["id"]: (edge["source"], edge["target"], edge["label"], edge["metadata"])
                for edge in document["edges"]}

    assert relationship_evidence(original) == relationship_evidence(reflow)
    assert original["metadata"] == reflow["metadata"]
    report = ComparePreviews(
        {"Original version captions": original, "Centered caption proposal": centered,
         "Reviewed compact captions": refined, "Publication reflow": reflow},
        output / "comparison", width=1600, height=900, minimum_label_size=16, channel="chrome")
    before, direct, final, arranged = report["candidates"]
    assert report["sameTopology"]
    assert before["text"]["distantCaptions"] > final["text"]["distantCaptions"]
    assert direct["routes"]["estimatedCaptionConflicts"] > final["routes"]["estimatedCaptionConflicts"] == 0
    assert final["text"]["clipped"] == final["text"]["small"] == 0
    assert arranged["text"]["distantCaptions"] < final["text"]["distantCaptions"]
    assert arranged["text"]["clipped"] == arranged["text"]["small"] == 0
    assert arranged["routes"]["crossingPairs"] == final["routes"]["crossingPairs"]
    Save(refined, output / "reviewed.diagram.json")
    Save(reflow, output / "reflow.diagram.json")
    assert Open(output / "reviewed.diagram.json") == refined
    assert Open(output / "reflow.diagram.json") == reflow
    receipt = {"exactRoutesPreserved": 10, "movedCaptions": proposal["moved"],
               "candidates": [{key: item[key] for key in ("name", "text", "routes")} for item in report["candidates"]]}
    (output / "receipt.json").write_text(json.dumps(receipt, indent=2), encoding="utf-8")
    print(json.dumps(receipt, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    verify(args.source, args.output)
