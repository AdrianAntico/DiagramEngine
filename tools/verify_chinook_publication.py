"""Create two editable publications and validate the declared foreign keys."""
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET
import json
import sqlite3
import sys

import diagramengine as de

CATALOG = {
    "Catalog": ("Album", "Artist", "Genre", "MediaType", "Track"),
    "Playlist membership": ("Playlist", "PlaylistTrack"),
    "Customer and billing": ("Customer", "Employee", "Invoice", "InvoiceLine"),
}
SCHEMA_HASH = "bdf635be69850bd3be09c9a2dbeef7ddfb80036bd3ef3381383cd03b61e4a61a"
FRAME = {"width": 1440, "height": 900, "minimum_label_size": 13, "channel": "chrome"}


def design(source, dark):
    if dark:
        canvas, ink, card, route = "#181C20", "#FFF4D6", "#201F1E", "#FFCE91"
        group_treatments = [("#243F41", "#2D6B67", "#75D0C0"), ("#352C46", "#565075", "#B5A6EF"),
                            ("#452B1E", "#795036", "#EABB81")]
    else:
        canvas, ink, card, route = "#F7F1E5", "#253840", "#FFFCF2", "#375B66"
        group_treatments = [("#D3E9DD", "#F0F8E9", "#28726B"), ("#E0DFEF", "#F5F0F7", "#66619E"),
                            ("#ECD7BB", "#FAEDDB", "#975628")]
    base = de.Restyle(source, de.DesignParams(
        theme=de.ThemeParams(mode="ink" if dark else "executive", background=canvas,
                             foreground=ink, node_background=card, muted=route, accent=route, grid_color=route),
        technical_style=de.NodeStyleParams(fill=card, color=ink, border_color=route, border_width=1.5,
                                           font_family="Arial", font_size=15, font_weight=500, shadow=False),
        edge_style=de.EdgeStyleParams(color=route, label_color=ink, width=1.6),
    ))
    groups, table_group = [], {}
    for i, ((topic, tables), (fill, highlight, border)) in enumerate(zip(CATALOG.items(), group_treatments)):
        identity = f"topic-{i}"
        groups.append(de.Node(identity, topic, de.NodeParams(shape="group", width=500, height=300),
            de.NodeStyleParams(fill=fill, fill_end=highlight, fill_angle=20, color=ink, border_color=border,
                               border_width=2, font_family="Inter", font_size=25, font_weight=700, shadow=False)))
        table_group.update({table: identity for table in tables})
    assert set(table_group) == {node["label"] for node in source["nodes"]}
    children = [{**node, "NodeParams": {**node["NodeParams"], "parent": table_group[node["label"]]}}
                for node in base["nodes"]]
    layout = de.LayoutParams(
        algorithm="elk-layered", direction="TB" if dark else "LR", header=54, padding=24,
        gap=40, rank_gap=85, snap=False,
    )
    content = de.Diagram([*groups, *children], base["edges"], id=source["id"], title=source["title"],
                         ThemeParams=de.ThemeParams(**base["ThemeParams"]), LayoutParams=layout,
                         metadata=base["metadata"])
    return de.Arrange(content, LayoutParams=layout)


def framing(dark):
    fill, end, ink, stroke, label, context = (
        ("#442A20", "#755031", "#FFF0CC", "#E6BA7F", 39, "#28353A") if dark
        else ("#173F3B", "#416C57", "#FFF7DD", "#559080", 35, "#F3E5CB"))
    return de.PublicationEditorialParams(
        placement="rail" if dark else "banner",
        context="Schema review\n11 tables / 11 declared foreign keys",
        heading_style=de.NodeStyleParams(fill=fill, fill_end=end, fill_angle=24, color=ink,
            border_color=stroke, radius=17, font_size=label, font_weight=700, shadow=False),
        context_style=de.NodeStyleParams(fill=context, color=ink if dark else "#273A3C",
            border_color=stroke, radius=13, font_size=18, font_weight=500, shadow=False),
    )


def declared(source, database):
    labels = {record["id"]: record["label"] for record in source["nodes"]}
    declared = []
    uri = database.absolute().as_uri() + "?mode=ro&immutable=1"
    with sqlite3.connect(uri, uri=True) as db:
        for table in labels.values():
            for fk, sequence, parent, child_col, parent_col in db.execute(
                'SELECT id,seq,"table","from","to" FROM pragma_foreign_key_list(?)', (table,)):
                declared.append((table, parent, fk, sequence, child_col, parent_col))
    native = [(labels[edge["source"]], metadata["declared_parent"], metadata["foreign_key_id"],
               pair["sequence"], pair["child"], pair["parent"])
              for edge in source["edges"] for metadata in [edge["metadata"]["sqlite"]] for pair in metadata["columns"]]
    assert sorted(native) == sorted(declared) and len(declared) == 11
    return {edge["id"]: (edge["source"], edge["target"], edge["metadata"]) for edge in source["edges"]}


database, output = map(Path, sys.argv[1:])
output.mkdir()
assert sha256(database.read_bytes()).hexdigest() == SCHEMA_HASH
source = de.ImportSQLiteSchema(database, id="chinook", title="Chinook media catalog")
edges = declared(source, database)
source_node_values = {node["id"]: (node["label"], node["metadata"], node["NodeContentParams"])
                      for node in source["nodes"]}
plain = de.Arrange(source)
books = {}
for title, dark in (("Editorial banner", False), ("Operations rail", True)):
    styled = design(source, dark)
    frame = de.PublicationParams(width=1512, height=945, minimum_label=13, editorial=framing(dark))
    book = de.ComposePublication(styled, frame)
    assert book["pages"][-1] == styled
    observed = {edge["id"]: (edge["source"], edge["target"], edge["metadata"])
                for page in book["pages"][:-1] for edge in page["edges"] if edge["id"] in edges}
    assert observed == edges
    assert all((node["label"],node["metadata"],node["NodeContentParams"]) == source_node_values[node["id"]]
               for node in styled["nodes"] if node["id"] in source_node_values)
    target = output / (title.lower().replace(" ", "-") + ".diagram.json")
    de.Save(book, target)
    assert de.Open(target) == book
    books[title] = book

views = {"Physical schema": plain, **{name:book["pages"][0] for name,book in books.items()}}
comparison = de.ComparePreviews(views, output/"comparison", **FRAME)
catalog = {row["name"]: row for row in comparison["candidates"]}
chosen = "Operations rail"
page = views[chosen]
inspection = de.InspectPreview(output/"comparison", candidate=chosen)
assert sha256(inspection["png"]).hexdigest() == inspection["image"]["sourcePngSha256"]
review = de.ExportReviewedDiagram(page, output/"comparison", output/"reviewed-overview",
                                  candidate=chosen, expected_png_sha256=inspection["image"]["sourcePngSha256"])
assert review["nativeSha256"] == catalog[chosen]["nativeSha256"]
book = books[chosen]
de.Export(book, output/"chinook.pptx")
de.Export(book, output/"chinook.html", mode="reader")
with ZipFile(output/"chinook.pptx") as archive:
    members = [name for name in archive.namelist() if name.startswith("ppt/slides/slide") and name.endswith(".xml")]
    for name in members:
        slide = ET.fromstring(archive.read(name))
        for connector in slide.findall(".//{*}cxnSp"):
            assert connector.find(".//{*}stCxn") is not None and connector.find(".//{*}endCxn") is not None
    body = json.loads(ET.fromstring(archive.read("customXml/item1.xml")).text)
    assert body["document"] == book
namespace = {}
exec(de.Code(book), namespace)
assert namespace["diagram"] == book
(output/"chinook.R").write_text(de.Code(book, language="r"), encoding="utf-8")
receipt = {"tables":len(source["nodes"]), "declaredForeignKeys":len(edges), "pages":len(book["pages"]),
           "sourceSha256":SCHEMA_HASH, "compared":list(catalog), "selected":chosen,
           "labelMetrics":{name:row["text"] for name,row in catalog.items()}, "exactSavedReopen":True,
           "nativeOfficeConnections":True, "reviewedImageSha256":review["previewSha256"]}
(output/"receipt.json").write_text(json.dumps(receipt,indent=2)+"\n",encoding="utf-8")
print(json.dumps(receipt,indent=2))
