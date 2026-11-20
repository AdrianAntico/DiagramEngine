"""Reproduce the Apache Airflow 3.1 editorial publication from official release YAML."""
import argparse
from dataclasses import replace
from hashlib import sha256
import json
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

import diagramengine as de

ROLES = {
    "control": ("Airflow control plane", ("airflow-apiserver", "airflow-scheduler", "airflow-dag-processor", "airflow-triggerer")),
    "jobs": ("Task execution & bootstrap", ("airflow-worker", "airflow-init")),
    "state": ("Database & broker", ("postgres", "redis")),
    "tools": ("Optional tools", ("airflow-cli", "flower")),
}
SOURCE_SHA = "654e696a71d6986560943672eba264b912a918ae04ad3000bb090c2845f8c73d"
SOURCE_URL = "https://airflow.apache.org/docs/apache-airflow/3.1.0/docker-compose.yaml"
CONTEXT = "Local quickstart · 10 declared services · 23 startup dependencies"
BASE = dict(width=1600, height=1000, minimum_label=13)


def identity(value):
    return (type(value).__name__, value)


def family_palette(light):
    if light:
        return {
            "control": ("#216B69", "#DDEDEA"), "jobs": ("#8F541B", "#F7E9D3"),
            "state": ("#355B8F", "#E6EFF8"), "tools": ("#654784", "#EFE7F5"),
        }
    return {
        "control": ("#82D1C4", "#163E43"), "jobs": ("#F1BC80", "#46301F"),
        "state": ("#A2C6ED", "#223851"), "tools": ("#D0B7EA", "#3A2B51"),
    }


def styled_source(imported, light):
    colors = family_palette(light)
    membership = {label: category for category, (_, labels) in ROLES.items() for label in labels}
    assert set(membership) == {node["label"] for node in imported["nodes"]}
    foreground = "#152935" if light else "#F2EEDA"
    mode = "executive" if light else "ink"
    background, card, route = ("#F4F0E6", "#FFFCF4", "#526B76") if light else ("#101D2C", "#182736", "#ADCBD1")
    group_nodes = [
        de.Node("role-" + category, title,
                de.NodeParams(shape="group", x=(i % 2) * 680, y=(i // 2) * 450, width=620, height=405),
                de.NodeStyleParams(fill=colors[category][1], border_color=colors[category][0],
                                   color=foreground, border_width=2.2, font_size=22, font_weight=700, shadow=False),
                metadata={"presentationRole": category})
        for i, (category, (title, _)) in enumerate(ROLES.items())
    ]
    placed = {role: 0 for role in ROLES}
    for record in imported["nodes"]:
        category = membership[record["label"]]
        i = placed[category]
        placed[category] += 1
        record = {**record, "NodeParams": {
            **record["NodeParams"], "parent": "role-" + category,
            "x": 32+(i%2)*295, "y": 55+(i//2)*130, "width": 260, "height": 90,
        }}
        group_nodes.append({**record, "NodeStyleParams": {
            **record["NodeStyleParams"], "fill": card, "border_color": colors[category][0],
            "fill_end": colors[category][1], "fill_angle": 90, "fill_stops": [],
            "color": foreground, "font_size": 16, "border_width": 1.5, "shadow": False,
        }})
    edges = [{**edge, "EdgeStyleParams": {**edge["EdgeStyleParams"], "color": route, "label_color": foreground}}
             for edge in imported["edges"]]
    return de.Diagram(group_nodes, edges, id=imported["id"], title=imported["title"], metadata=imported["metadata"],
                      ThemeParams=de.ThemeParams(mode=mode, background=background, foreground=foreground,
                                                 node_background=card, grid_color=route,
                                                 accent=colors["control"][0], muted=route))


def options(placement, light):
    if light:
        headline = de.NodeStyleParams(fill="#16444A", fill_end="#236460", fill_angle=20,
                                      color="#FFF8DD", border_color="#256260", radius=11,
                                      font_size=39, border_width=2, font_weight=700, shadow=False)
        reader = de.NodeStyleParams(fill="#FAF2DC", color="#294749", border_color="#B8A879", radius=11,
                                    font_size=18, font_weight=550, shadow=False)
    else:
        headline = de.NodeStyleParams(fill="#18304A", fill_end="#295779", fill_angle=65,
                                      color="#F9F0D0", border_color="#79B4C4", radius=11,
                                      font_size=40, border_width=2, font_weight=700, shadow=False)
        reader = de.NodeStyleParams(fill="#192E43", color="#D0E4EB", border_color="#507389", radius=11,
                                    font_size=18, font_weight=550, shadow=False)
    return de.PublicationParams(**BASE, editorial=de.PublicationEditorialParams(placement, CONTEXT, headline, reader))


def declared_nodes(source):
    return {identity(n["id"]): (n["label"], n["NodeContentParams"], n["ports"], n["metadata"])
            for n in source["nodes"] if n["id"] not in {"role-"+k for k in ROLES}}


def declared_edges(source):
    return {identity(e["id"]): (identity(e["source"]), identity(e["target"]), e["label"],
                                 {name: e["EdgeParams"][name] for name in ("direction","source_port","target_port")},
                                 e["metadata"]) for e in source["edges"]}


def verified_book(book, path, source, imported):
    assert not de.CompareRevisions(book["pages"][-1], source)
    de.Save(book, path.with_suffix(".diagram.json"))
    assert de.Open(path.with_suffix(".diagram.json")) == book
    assert declared_nodes(source) == declared_nodes(imported)
    assert declared_edges(source) == declared_edges(imported)
    page = book["pages"][0]
    index = page["metadata"]["publicationIndex"]
    assert {identity(entry["id"]) for entry in index["nodes"]} == {identity(n["id"]) for n in source["nodes"]}
    assert {identity(entry["id"]) for entry in index["edges"]} == set(declared_edges(source))
    exact = {}
    for derived in book["pages"][:-1]:
        for key, value in declared_edges(derived).items():
            if key in declared_edges(source):
                assert key not in exact
                exact[key] = value
    assert exact == declared_edges(source)
    heading = [(n["metadata"]["publicationRole"],n["label"],n["NodeParams"]) for n in page["nodes"]
               if n["metadata"].get("publicationRole","").startswith("editorial-")]
    return {"overview": page["id"], "book":len(book["pages"]), "framing":heading,
            "shapeRoutes":page["metadata"]["publicationMetrics"]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("compose", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--channel", default="chrome")
    args = parser.parse_args()
    evidence = args.output
    evidence.mkdir()
    assert sha256(args.compose.read_bytes()).hexdigest() == SOURCE_SHA
    raw = de.ImportCompose(args.compose, id="airflow-3.1.0", title="Apache Airflow 3.1")
    assert len(raw["nodes"]) == 10
    assert len(raw["edges"]) == 23
    copper = styled_source(raw, light=True)
    slate = styled_source(raw, light=False)
    first = de.ComposePublication(copper, de.PublicationParams(**BASE))
    banner = de.ComposePublication(copper, options("banner", True))
    rail = de.ComposePublication(slate, options("rail", False))
    evidence_records = {}
    for name, book, model in (("Reference layout", first, copper), ("Editorial banner", banner, copper), ("Operations rail", rail, slate)):
        evidence_records[name] = verified_book(book, evidence/name.lower().replace(" ","-"), model, raw)
    comparison = de.ComparePreviews(
        {n: b["pages"][0] for n,b in (("Reference layout",first),("Editorial banner",banner),("Operations rail",rail))},
        evidence/"overview-comparison", width=1440, height=900, minimum_label_size=14, channel=args.channel,
    )
    for candidate in comparison["candidates"]:
        measured = candidate["text"]
        assert measured["clipped"] == measured["covered"] == measured["lowContrast"] == 0
    subsystem = next(page for page in banner["pages"] if page["metadata"].get("publication",{}).get("kind") == "detail"
                     and any(node["label"]=="airflow-apiserver" for node in page["nodes"]))
    detail = de.RenderPreview(subsystem, evidence/"control-plane", width=1440,height=900,minimum_label_size=14, channel=args.channel)
    assert detail["text"]["clipped"] == detail["text"]["covered"] == detail["text"]["lowContrast"] == 0
    de.Export(banner, evidence/"editorial-banner.pptx")
    de.Export(banner, evidence/"editorial-banner.html", mode="reader")
    with ZipFile(evidence/"editorial-banner.pptx") as deck:
        slide = ElementTree.fromstring(deck.read("ppt/slides/slide1.xml"))
        ns = {"p": "http://schemas.openxmlformats.org/presentationml/2006/main",
              "a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
        natives = slide.findall(".//p:sp", ns)
        labels = [["".join(t.itertext()) for t in node.findall(".//a:t", ns)] for node in natives]
        assert any("Apache Airflow 3.1" in " ".join(text) for text in labels)
        assert any("Local quickstart" in " ".join(text) for text in labels)
        assert slide.findall(".//p:cxnSp", ns)
    save_read = de.Open(evidence/"editorial-banner.diagram.json")
    assert de.RefreshPublication(save_read, copper)["status"] == "ready"
    namespace = {}
    generated = de.Code(save_read)
    (evidence/"editorial-banner.py").write_text(generated, encoding="utf8")
    (evidence/"editorial-banner.R").write_text(de.Code(save_read,language="r"), encoding="utf8")
    exec(generated,namespace)
    assert namespace["diagram"] == save_read
    (evidence/"proof.json").write_text(json.dumps({"compose":SOURCE_URL, "sha256":SOURCE_SHA,
                                                     "declarations":len(raw["nodes"]), "relationships":len(raw["edges"]),
                                                     "candidates":evidence_records}, indent=2),encoding="utf8")


if __name__ == "__main__":
    main()
