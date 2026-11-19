"""Verify a public SQLite source-to-visual workflow with the installed agent tools."""
import argparse
import asyncio
from contextlib import closing
from hashlib import sha256
import json
import os
from pathlib import Path
import shutil
import sqlite3
import sys
from time import perf_counter
from xml.etree import ElementTree
from zipfile import ZipFile

import diagramengine as de
from mcp import Client, StdioServerParameters


SOURCE_SHA256 = "bdf635be69850bd3be09c9a2dbeef7ddfb80036bd3ef3381383cd03b61e4a61a"
FOCUS = ["Track", "Album", "Artist", "Genre", "MediaType"]


async def verify(source, output):
    assert sha256(source.read_bytes()).hexdigest() == SOURCE_SHA256
    output.mkdir()
    local = output / "Chinook_Sqlite.sqlite"
    shutil.copyfile(source, local)
    setup = StdioServerParameters(
        command=sys.executable,
        args=["-m", "diagramengine", "--workspace", str(output), "mcp"],
        env=dict(os.environ),
    )
    elapsed = {}
    async with Client(setup) as client:
        async def call(name, **arguments):
            started = perf_counter()
            result = await client.call_tool(name, arguments)
            elapsed.setdefault(name, []).append(round(perf_counter() - started, 3))
            assert not result.is_error, (name, result.content)
            return result.structured_content

        operation, = (t for t in (await client.list_tools()).tools if t.name == "diagram_import_sqlite_schema")
        assert operation.input_schema["properties"]["path"]["type"] == "string"
        full = await call("diagram_import_sqlite_schema", path=local.name)
        assert full["metadata"]["source"]["sha256"] == SOURCE_SHA256
        assert len(full["nodes"]) == len(full["edges"]) == 11
        names = {node["id"]: node["metadata"]["sqlite"]["name"] for node in full["nodes"]}
        columns = sum(len(node["metadata"]["sqlite"]["columns"]) for node in full["nodes"])
        assert columns == 64
        with closing(sqlite3.connect(local.as_uri() + "?mode=ro&immutable=1", uri=True)) as db:
            for node in full["nodes"]:
                record = node["metadata"]["sqlite"]
                expected = db.execute("SELECT * FROM pragma_table_xinfo(?)", (record["name"],)).fetchall()
                assert expected == [
                    (column["cid"], column["name"], column["declared_type"], int(column["not_null"]),
                     column["default_sql"], column["primary_key_rank"], column["hidden"])
                    for column in record["columns"]
                ]
            for label, table in names.items():
                declared = db.execute("SELECT * FROM pragma_foreign_key_list(?)", (table,)).fetchall()
                pictured = [
                    (record["foreign_key_id"], pair["sequence"], record["declared_parent"], pair["child"],
                     pair["parent_declared"], record["on_update"], record["on_delete"], record["match"])
                    for edge in full["edges"] if edge["source"] == label
                    for record in [edge["metadata"]["sqlite"]]
                    for pair in record["columns"]
                ]
                assert sorted(declared) == sorted(pictured)
        de.Save(full, output / "full.diagram.json")

        focus = await call("diagram_import_sqlite_schema", path=local.name, tables=FOCUS,
                           title="Chinook catalog dependencies")
        assert len(focus["nodes"]) == 5 and len(focus["edges"]) == 4
        assert {(names[e["source"]], names[e["target"]]) for e in focus["edges"]} == {
            ("Track", "Genre"), ("Track", "MediaType"), ("Track", "Album"), ("Album", "Artist"),
        }
        arranged = await call("diagram_arrange", document=focus)
        assert arranged["edges"] == focus["edges"]
        route = await call("diagram_review_routes", document=arranged)
        assert route["coverage"]["total"] == 4
        rendered = await call("diagram_render_preview", document=arranged, output="preview", width=1600,
                              height=900, minimum_label_size=12, channel="chrome", pdf=True)
        assert rendered["text"]["clipped"] == rendered["text"]["small"] == 0
        await call("diagram_save", document=arranged, path="focus.diagram.json")
        assert await call("diagram_open", path="focus.diagram.json") == arranged
        await call("diagram_export", document=arranged, format="pptx", path="focus.pptx")
        await call("diagram_export", document=arranged, format="html", path="focus.html", mode="reader")
        for language in ("r", "python"):
            generated = await call("diagram_code", document=arranged, language=language)
            (output / ("focus.R" if language == "r" else "focus.py")).write_text(generated["code"], encoding="utf-8")
        reconstructed = {}
        exec(compile((output / "focus.py").read_text(encoding="utf-8"), "focus.py", "exec"), reconstructed)
        assert reconstructed["diagram"] == arranged

        record = next(node for node in focus["nodes"] if node["metadata"]["sqlite"]["name"] == "Track")
        reviewed = await call("diagram_update", document=focus, target=record["id"], label="Catalog tracks")
        revision = output / "source-revision.sqlite"
        shutil.copyfile(local, revision)
        with closing(sqlite3.connect(revision)) as db:
            # An explicit test revision of the public backup, held separate from the downloaded bytes.
            db.execute("ALTER TABLE Track ADD COLUMN ReviewTag TEXT")
            db.commit()
        incoming = await call("diagram_import_sqlite_schema", path=revision.name, tables=FOCUS,
                              title="Chinook catalog dependencies")
        assert incoming["edges"] == focus["edges"] and incoming["metadata"]["source"]["sha256"] != SOURCE_SHA256
        refresh = await call("diagram_reconcile_revisions", base=focus, reviewed=reviewed, incoming=incoming)
        assert refresh["status"] == "ready"
        refreshed = next(node for node in refresh["document"]["nodes"] if node["id"] == record["id"])
        assert refreshed["label"] == "Catalog tracks"
        assert refreshed["metadata"]["sqlite"]["columns"][-1]["name"] == "ReviewTag"
        de.Save(refresh["document"], output / "refresh.diagram.json")

    with ZipFile(output / "focus.pptx") as deck:
        ns = {"p": "http://schemas.openxmlformats.org/presentationml/2006/main",
              "a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
        slide = ElementTree.fromstring(deck.read("ppt/slides/slide1.xml"))
        assert len(slide.findall(".//p:cxnSp", ns)) == 4
        assert len(slide.findall(".//a:stCxn", ns)) == len(slide.findall(".//a:endCxn", ns)) == 4
        assert json.loads(ElementTree.fromstring(deck.read("customXml/item1.xml")).text)["document"] == arranged
    assert sha256(local.read_bytes()).hexdigest() == SOURCE_SHA256
    receipt = {
        "sourceSha256": SOURCE_SHA256, "sourceTables": 11, "sourceColumns": columns, "sourceForeignKeys": 11,
        "focusTables": FOCUS, "focusForeignKeys": 4, "render": rendered["text"],
        "crossingPairs": len(route["intersections"]["pairs"]), "humanDiagramEdits": 0,
        "sameNativeRefresh": True, "elapsedSecondsByMcpOperation": elapsed,
    }
    (output / "receipt.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(receipt, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    arguments = parser.parse_args()
    asyncio.run(verify(arguments.source.resolve(), arguments.output.resolve()))
