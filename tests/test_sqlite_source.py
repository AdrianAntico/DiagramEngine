from contextlib import closing
from itertools import combinations
from hashlib import sha256
import json
import sqlite3
import subprocess
import sys
from xml.etree import ElementTree
from zipfile import ZipFile

import pytest

from diagramengine import Code, Discover, Export, ImportSQLiteSchema, Open, Save


def test_imported_schema_places_variable_size_cards_without_overlap(tmp_path):
    path = tmp_path / "card-layout.sqlite"
    with closing(sqlite3.connect(path)) as db:
        db.executescript(
            'CREATE TABLE distant_child(id INTEGER PRIMARY KEY, distant_column_that_really_needs_space TEXT);'
            'CREATE TABLE typed_key(id INTEGER PRIMARY KEY);'
            'CREATE TABLE several_members(a, b, c, d, e, f, g, h, i, j, k, l);'
            'CREATE TABLE wide_name_child(id INTEGER REFERENCES typed_key(id));'
            'CREATE TABLE fifth(id INTEGER);'
        )
    document = ImportSQLiteSchema(path)
    cards = [node["NodeParams"] for node in document["nodes"]]
    for first, second in combinations(cards, 2):
        assert (first["x"] + first["width"] <= second["x"] or
                second["x"] + second["width"] <= first["x"] or
                first["y"] + first["height"] <= second["y"] or
                second["y"] + second["height"] <= first["y"])
    assert len(document["edges"]) == 1
    assert ImportSQLiteSchema(path) == document


def source(tmp_path):
    path = tmp_path / "prepared # catalog.sqlite"
    with closing(sqlite3.connect(path)) as db:
        db.executescript("""
            PRAGMA foreign_keys = OFF;
            CREATE TABLE parent("SKU" TEXT, revision INTEGER,
                                PRIMARY KEY("SKU", revision)) WITHOUT ROWID;
            CREATE TABLE "Å" (id INTEGER PRIMARY KEY);
            CREATE TABLE "å" (id INTEGER PRIMARY KEY);
            CREATE TABLE "child's items"(
                id INTEGER PRIMARY KEY,
                sku TEXT NOT NULL,
                revision INTEGER,
                a INTEGER REFERENCES "Å"(id),
                b INTEGER REFERENCES "å"(id),
                previous INTEGER REFERENCES "child's items"(ID) ON UPDATE CASCADE,
                bad INTEGER REFERENCES missing_table(id),
                wrong INTEGER REFERENCES parent(no_such_column),
                incorrect_length INTEGER REFERENCES parent,
                nickname TEXT DEFAULT 'prepared',
                display TEXT GENERATED ALWAYS AS (sku || nickname) STORED,
                FOREIGN KEY(sku, revision) REFERENCES PARENT ON DELETE CASCADE
            );
            INSERT INTO "child's items" (id, sku) VALUES (1, 'only-in-the-application-row');
            CREATE VIEW "view" AS SELECT * FROM "child's items";
            CREATE TRIGGER absent_function AFTER UPDATE ON parent BEGIN
                SELECT unavailable_application_function(NEW.revision);
            END;
        """)
    return path


def test_declared_compound_and_implicit_parent_keys_and_persistence(tmp_path):
    path = source(tmp_path)
    raw = path.read_bytes()
    document = ImportSQLiteSchema(path)
    assert "tables" in Discover("ImportSQLiteSchema")["ImportSQLiteSchema"]
    assert document["metadata"]["source"]["sha256"] == sha256(raw).hexdigest()
    assert document["metadata"]["source"]["bytes"] == len(raw)
    assert "only-in-the-application-row" not in json.dumps(document)
    nodes = {node["metadata"]["sqlite"]["name"]: node for node in document["nodes"]}
    assert set(nodes) == {"parent", "Å", "å", "child's items"}
    assert nodes["parent"]["metadata"]["sqlite"]["without_rowid"] is True
    child = nodes["child's items"]
    assert child["NodeContentParams"]["kind"] == "erd-entity"
    columns = {column["name"]: column for column in child["metadata"]["sqlite"]["columns"]}
    assert columns["sku"]["not_null"] is True
    assert columns["nickname"]["default_sql"] == "'prepared'"
    assert columns["display"]["hidden"] == 3
    assert "FK sku" in child["NodeContentParams"]["details"]
    edges = {edge["target"]: edge for edge in document["edges"]}
    assert set(edges) == {n["id"] for n in nodes.values()}
    compound = edges[nodes["parent"]["id"]]["metadata"]["sqlite"]
    assert compound["declared_parent"] == "PARENT"
    assert compound["on_delete"] == "CASCADE"
    assert compound["columns"] == [
        {"sequence": 0, "child": "sku", "parent_declared": None, "parent": "SKU"},
        {"sequence": 1, "child": "revision", "parent_declared": None, "parent": "revision"},
    ]
    assert edges[child["id"]]["metadata"]["sqlite"]["columns"][0]["parent"] == "id"
    assert {item["reason"] for item in child["metadata"]["unresolved_foreign_keys"]} == {
        "missing_parent_table", "missing_parent_column", "implicit_primary_key_length_mismatch",
    }
    destination = tmp_path / "native.json"
    Save(document, destination)
    assert Open(destination) == document
    generated = {}
    exec(Code(document), generated)
    assert generated["diagram"] == document
    assert path.read_bytes() == raw


def test_focused_tables_keep_ids_and_withhold_out_of_scope_constraints(tmp_path):
    path = source(tmp_path)
    full = ImportSQLiteSchema(path)
    chosen = ImportSQLiteSchema(path, ["CHILD'S ITEMS", "parent"], id=0, title="One declared branch")
    assert chosen["id"] == 0 and chosen["title"] == "One declared branch"
    assert chosen["metadata"]["source"]["tables"] == ["child's items", "parent"]
    assert {edge["id"] for edge in chosen["edges"]} <= {edge["id"] for edge in full["edges"]}
    assert len(chosen["edges"]) == 2
    child = chosen["nodes"][0]
    omitted = [item for item in child["metadata"]["unresolved_foreign_keys"] if item["reason"] == "different_table_scope"]
    assert {item["declared_parent"] for item in omitted} == {"Å", "å"}
    for invalid in ([], ["view"], ["missing"], ["parent", "PARENT"]):
        with pytest.raises(ValueError):
            ImportSQLiteSchema(path, invalid)

    result = subprocess.run(
        [sys.executable, "-m", "diagramengine", "--workspace", str(tmp_path), "import-sqlite-schema",
         path.name, "via-cli.json", "--table", "CHILD'S ITEMS", "--table", "parent",
         "--title", "Selected branch"], check=True, capture_output=True, text=True,
    )
    assert json.loads(result.stdout)["source"]["tables"] == ["child's items", "parent"]
    assert Open(tmp_path / "via-cli.json") == ImportSQLiteSchema(
        path, ["child's items", "parent"], title="Selected branch",
    )


def test_journal_and_file_refusals(tmp_path):
    text = tmp_path / "script.sql"
    text.write_text("CREATE TABLE records(id INTEGER);", encoding="utf-8")
    with pytest.raises(ValueError, match="format-3"):
        ImportSQLiteSchema(text)
    path = tmp_path / "open.sqlite"
    with closing(sqlite3.connect(path)) as db:
        db.execute("PRAGMA journal_mode = WAL")
        db.execute("CREATE TABLE records(id INTEGER)")
        db.commit()
        with pytest.raises(ValueError, match="journal sidecar"):
            ImportSQLiteSchema(path)
    assert ImportSQLiteSchema(path)["metadata"]["source"]["tables"] == ["records"]


def test_wide_table_keeps_full_catalog_when_preview_omits_rows(tmp_path):
    path = tmp_path / "wide.sqlite"
    with closing(sqlite3.connect(path)) as db:
        db.execute("CREATE TABLE wide(" + ", ".join(f"c{i} INTEGER" for i in range(18)) + ")")
    diagram = ImportSQLiteSchema(path)
    node = diagram["nodes"][0]
    assert len(node["metadata"]["sqlite"]["columns"]) == 18
    assert node["NodeContentParams"]["footer"] == "6 more columns in source metadata"
    deck = tmp_path / "wide.pptx"
    Export(diagram, deck)
    with ZipFile(deck) as archive:
        tree = ElementTree.fromstring(archive.read("ppt/slides/slide1.xml"))
        texts = [item.text for item in tree.findall(".//{http://schemas.openxmlformats.org/drawingml/2006/main}t")]
        assert "6 more columns in source metadata" in texts
