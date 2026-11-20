"""Reconstruct the readable workflow in the Foxcoon photograph as an editable diagram."""

import argparse
from hashlib import sha256
import json
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

import diagramengine as de


SOURCE_SHA256 = "c4740e9b3d19ab781d4a4b6a860a8aa4826615789bcb174e7e954a06d8dba88d"
# The boxes and arrowheads below were read against the pinned 1280 × 779
# photograph. Bounds are approximate review coordinates in the source pixels.
READINGS = [
    ("game-input", "Game data\nJSON files", (47, 118, 110, 109), "database", 0),
    ("node-61-262", "Reflection data\nJSON files", (46, 260, 181, 107), "database", 0),
    ("node-304-55", "Game statistics", (300, 51, 194, 90), "roundrect", 1),
    ("node-303-178", "Merge by date", (301, 174, 206, 64), "roundrect", 1),
    ("node-277-315", "Predictive modelling", (270, 312, 205, 111), "roundrect", 1),
    ("name-features", "Player names and\ncommander names", (279, 442, 226, 116), "roundrect", 2),
    ("bert", "BERT tokenizer", (557, 466, 187, 101), "roundrect", 3),
    ("play-pattern", "Player name and\nplay pattern", (279, 615, 230, 128), "roundrect", 2),
    ("sentiment", "Sentiment analysis", (552, 615, 171, 129), "roundrect", 3),
    ("score", "Score for how much fun\nplayers are to play against", (754, 606, 286, 141), "roundrect", 3),
]
LINKS = [
    ("game-input", "node-304-55", (289, 98)),
    ("game-input", "node-303-178", (285, 188)),
    ("node-61-262", "node-303-178", (292, 217)),
    ("node-303-178", "node-277-315", (369, 311)),
    ("node-277-315", "name-features", (385, 440)),
    ("name-features", "bert", (551, 502)),
    ("node-277-315", "play-pattern", (275, 640)),
    ("play-pattern", "sentiment", (543, 670)),
    ("sentiment", "score", (762, 660)),
]
PALETTE = (
    ("#E3F1EE", "#53836E"), ("#DBEAF7", "#467491"),
    ("#F1E9F4", "#86628C"), ("#FCEDDC", "#996D45"),
)
PORTS = {
    "game-input": [de.Port("statistics", side="bottom", offset=.29, direction="output"),
                   de.Port("merge", side="bottom", offset=.73, direction="output")],
    "node-303-178": [de.Port("game", side="top", offset=.24, direction="input"),
                    de.Port("reflection", side="top", offset=.75, direction="input")],
}
ATTACHMENTS = {
    ("game-input", "node-304-55"): {"source_port": "statistics"},
    ("game-input", "node-303-178"): {"source_port": "merge", "target_port": "game"},
    ("node-61-262", "node-303-178"): {"target_port": "reflection"},
}


def prepare(auto):
    seen = {node["id"]: node for node in auto["nodes"]}
    nodes = []
    for identity, label, bounds, shape, role in READINGS:
        fill, border = PALETTE[role]
        original = seen.get(identity, {})
        nodes.append(de.Node(identity, label, de.NodeParams(
            shape=shape, width=264 if identity == "score" else 208, height=170 if shape == "database" else 82,
        ), de.NodeStyleParams(fill=fill, border_color=border, color="#152D3D",
                              border_width=1.7, radius=9, shadow=False, font_size=17),
            ports=PORTS.get(identity, ()),
            metadata={**original.get("metadata", {}),
                      "photograph_review": {"bounds": list(bounds), "method": "visual-reading"}}))
    edges = [
        de.Edge(f"observed-{index}", source, target,
                EdgeParams=de.EdgeParams(direction="directed", routing="orthogonal", arrow_size=8,
                                         **ATTACHMENTS.get((source, target), {})),
                EdgeStyleParams=de.EdgeStyleParams(color="#53758A", width=1.8),
                metadata={"photograph_review": {"arrowhead": list(point), "method": "visual-reading"}})
        for index, (source, target, point) in enumerate(LINKS, 1)
    ]
    document = de.Diagram(nodes, edges, id="player-analysis-workflow",
                          title="Player-analysis workflow from the photographed sketch",
                          ThemeParams=de.ThemeParams(mode="minimal-technical", background="#F4F7F8"),
                          LayoutParams=de.LayoutParams(algorithm="elk-layered", direction="TB",
                                                       gap=110, rank_gap=54, snap=False),
                          metadata={**auto["metadata"], "photograph_review": {
                              "scope": "Legible workflow boxes and joined arrows in the supplied photograph",
                              "omitted": "Hand-drawn plots and plot-only arrows lack a tabulated series",
                              "relationship_basis": "Visually checked endpoint and arrowhead",
                          }})
    return de.Arrange(document)


def verify(source, output):
    assert sha256(source.read_bytes()).hexdigest() == SOURCE_SHA256
    result = de.ReconstructRaster(source, normalize_lighting=True)
    auto = result["document"]
    assert len(auto["nodes"]) == 4 and not auto["edges"]
    revised = prepare(auto)
    assert len(revised["nodes"]) == 10 and len(revised["edges"]) == 9
    assert revised["metadata"]["reconstruction"]["reference"]["sha256"] == SOURCE_SHA256
    assert [(e["source"], e["target"], tuple(e["metadata"]["photograph_review"]["arrowhead"])) for
            e in revised["edges"]] == LINKS
    assert not de.ReviewRoutes(revised)["intersections"]["pairs"]
    output.mkdir()
    de.Save(auto, output / "automatic.diagram.json")
    report = de.ComparePreviews({"Automatic outlines": auto, "Reviewed source relationships": revised},
                                output / "comparison", reference=source, width=1600, height=900,
                                minimum_label_size=12, channel="chrome")
    assert report["reference"]["matchingCandidates"] == ["Automatic outlines", "Reviewed source relationships"]
    reviewed = de.InspectPreview(output / "comparison", candidate="Reviewed source relationships")
    receipt = de.ExportReviewedDiagram(revised, output / "comparison", output / "delivery",
                                       candidate="Reviewed source relationships",
                                       expected_png_sha256=reviewed["image"]["sourcePngSha256"])
    assert (output / "delivery/preview.png").read_bytes() == reviewed["png"]
    assert de.Open(output / "delivery/diagram.diagram.json") == revised
    with ZipFile(output / "delivery/diagram.pptx") as product:
        slide = ElementTree.fromstring(product.read("ppt/slides/slide1.xml"))
        links = slide.findall(".//{*}cxnSp")
        assert len(links) == 9
        assert all(link.find(".//{*}stCxn") is not None and link.find(".//{*}endCxn") is not None for link in links)
    print(json.dumps({"sourceSha256": SOURCE_SHA256, "automatic": {"nodes": 4, "edges": 0},
                      "reviewed": {"nodes": 10, "edges": 9, "text": reviewed["review"]["text"]},
                      "verifiedDelivery": receipt["nativeSha256"]}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    options = parser.parse_args()
    verify(options.source.resolve(), options.output.resolve())
