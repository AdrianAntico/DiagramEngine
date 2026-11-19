"""Compare published routes, shorter routes and a compact presentation treatment."""

import argparse
import asyncio
from base64 import b64decode
from hashlib import sha256
import json
import os
from pathlib import Path
import sys

from diagramengine import Open
from mcp import Client, StdioServerParameters


def world(document):
    nodes = {node["id"]: node["NodeParams"] for node in document["nodes"]}

    def position(identity):
        node = nodes[identity]
        parent = node["parent"]
        x, y = (0, 0) if parent is None else position(parent)
        return x + node["x"], y + node["y"]

    return {key: position(key) for key, node in nodes.items() if node["shape"] != "group"}


async def verify(source, published, output):
    baseline, prior = Open(source), Open(published)
    assert len(baseline["edges"]) == 14
    output.mkdir()
    setup = StdioServerParameters(command=sys.executable,
        args=["-m", "diagramengine", "--workspace", str(output), "mcp"], env=dict(os.environ))
    async with Client(setup) as client:
        async def call(name, **options):
            response = await client.call_tool(name, options)
            assert not response.is_error, (name, response.content)
            return response

        ids = [edge["id"] for edge in baseline["edges"]]
        proposal = (await call("diagram_separate_channels", document=baseline, ids=ids)).structured_content
        assert proposal["status"] == "improved"
        routed = proposal["document"]
        group, = (node["id"] for node in baseline["nodes"] if node["NodeParams"]["shape"] == "group")
        compact = (await call("diagram_fit_containers", document=routed, ids=[group])).structured_content
        node_by_id = {node["id"]: node for node in compact["nodes"]}
        starting_group = next(node for node in routed["nodes"] if node["id"] == group)["NodeParams"]
        fitted_group = node_by_id[group]["NodeParams"]
        assert fitted_group["width"] < starting_group["width"]
        # Keep the route that passes below the child bounds inside the frame.
        compact = (await call("diagram_update", document=compact, target=group,
                              NodeParams={**fitted_group, "height": fitted_group["height"] + 24})).structured_content
        assert world(prior) == world(baseline) == world(routed) == world(compact)
        assert compact["edges"] == routed["edges"]
        ink = (await call("diagram_restyle", document=compact, design={
            "theme": {"mode": "ink", "background": "#0C1724", "foreground": "#E9F7FA",
                      "node_background": "#193749", "accent": "#82E2D3", "font_family": "Arial"},
            "group_style": {"fill": "#112534", "border_color": "#335D70", "color": "#D9F1F2",
                            "shadow": False, "radius": 16},
            "node_style": {"fill": "#163649", "color": "#EDFAFC", "border_color": "#6BC9C5",
                           "fill_stops": [[0, "#1C4458", 1], [0.48, "#173647", 1], [1, "#152C3C", 1]],
                           "shadow": False, "radius": 11},
            "edge_style": {"color": "#82BAC9", "opacity": .85, "width": 2.1},
            "typography": {"font_family": "Arial", "heading_family": "Georgia", "body_size": 22},
        })).structured_content
        assert world(ink) == world(baseline)
        assert all(record["metadata"] == original["metadata"] and record["id"] == original["id"] and
                   record["label"] == original["label"] for record, original in
                   zip(ink["nodes"], baseline["nodes"], strict=True))
        assert [(e["id"], e["source"], e["target"], e["metadata"]) for e in ink["edges"]] == [
            (e["id"], e["source"], e["target"], e["metadata"]) for e in baseline["edges"]]
        candidates = {"Previously published": prior, "Shorter return connections": routed,
                      "Fitted paper": compact, "Fitted ink": ink}
        compared = await call("diagram_compare_previews", candidates=candidates, output="artwork",
                              width=1600, height=900, minimum_label_size=16, channel="chrome", include_png=True)
        report = compared.structured_content
        inline, = (item for item in compared.content if item.type == "image")
        png = (output / "artwork" / "comparison.png").read_bytes()
        assert b64decode(inline.data, validate=True) == png
        assert sha256(png).hexdigest() == report["artifacts"]["png"]["sha256"]
        assert [entry["name"] for entry in report["candidates"]] == list(candidates)
        assert report["sameTopology"]
        for index, document in enumerate(candidates.values(), 1):
            await call("diagram_save", document=document, path=f"candidate-{index}.diagram.json")
    receipt = {
        "fit": {"before": {field: starting_group[field] for field in ("width", "height")},
                "after": {field: fitted_group[field] for field in ("width", "height")}, "routeMargin": 24},
        "routeProposal": {key: proposal[key] for key in ("before", "after")},
        "comparison": report, "edgesPreserved": len(ids), "childWorldPositionsPreserved": True,
    }
    (output / "receipt.json").write_text(json.dumps(receipt, indent=2, allow_nan=False), encoding="utf-8")
    print(json.dumps({"fit": receipt["fit"],
                      "candidates": [{k: e[k] for k in ("name", "text", "routes")} for e in report["candidates"]]},
                     indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Original focused diagram with automatic ports")
    parser.add_argument("published", type=Path, help="Previously qualified native routed diagram")
    parser.add_argument("output", type=Path, help="New external evidence directory")
    args = parser.parse_args()
    asyncio.run(verify(args.source.resolve(), args.published.resolve(), args.output.resolve()))
