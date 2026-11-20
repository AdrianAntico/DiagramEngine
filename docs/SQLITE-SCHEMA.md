# SQLite schema to editable diagram

Use a closed, single-file SQLite backup to create an entity-relationship diagram from the database's own catalog. Each table is an editable native entity. Each connector is a declared foreign key from the child to the referenced parent. A compound key creates one connector with its column pairs in declaration order.

```python
from diagramengine import Arrange, Export, ImportSQLiteSchema, Save

source = ImportSQLiteSchema(
    "Chinook_Sqlite.sqlite",
    ["Track", "Album", "Artist", "Genre", "MediaType"],
    title="Chinook catalog dependencies",
)
diagram = Arrange(source)
Save(diagram, "catalog.diagram.json")
Export(diagram, "catalog.pptx")
Export(diagram, "catalog.html", mode="reader")
```

Omit the table list to see all ordinary tables in the main schema. To build a focused view, supply table names in the order you want in the native document. Imported table cards start in a size-aware grid. Use Arrange for a relationship-driven layout. In Studio, Find searches visible column and footer text as well as names and identities. SQLite's ASCII case-insensitive lookup accepts an alternate spelling while preserving the catalog spelling. Running the importer again against a new snapshot keeps table IDs and unchanged endpoint-pair IDs stable. Import comparable snapshots under the same diagram ID for native revision review. A renamed table has a new ID.

The CLI accepts repeated `--table` flags. The stdio MCP tool is `diagram_import_sqlite_schema` with `path`, optional `tables`, `id`, and `title`. Use a workspace-relative input path. Existing native tools arrange, render, revise, and publish the result. R can open, edit, generate code for, and publish the same diagram. Source intake runs in Python.

```powershell
python -m diagramengine --workspace . import-sqlite-schema Chinook_Sqlite.sqlite catalog.diagram.json --table Track --table Album --table Artist --table Genre --table MediaType
```

## Evidence and boundaries

The document's `metadata.source` records the SHA-256 and size of the exact inspected snapshot, schema version, and selected tables. A node's `metadata.sqlite` retains all column names, declared types, SQLite-reported nullability, default SQL text, primary key rank, and generated-column flags. The canvas displays up to the first 12 columns with shortened labels as needed. Foreign-key member pairs, declared parent spellings, SQLite's catalog ID, and update and delete actions are recorded on connectors. SQLite-reported values describe catalog metadata and do not establish data conformance, application behavior, uniqueness, or trigger behavior.

Supplied parent columns resolve by SQLite name lookup. When every parent column is omitted, the importer resolves the declared parent primary key in rank order and requires the number of members to agree. Unresolved and out-of-scope declarations remain on the child as `unresolved_foreign_keys`. Those declarations do not create a connector. Each identical repeated declaration remains a separate connector. Indistinguishable duplicate declarations have no individually persistent SQLite identity when a duplicate is added or removed.

The importer copies and hashes the bounded file into a private temporary snapshot and opens that copy in SQLite read-only mode. It rejects journal sidecars and changes observed during the copy. Supply a closed backup because reading a live database file cannot establish a consistent transaction. It reads catalog PRAGMAs without querying application rows, executing supplied SQL, loading extensions, or firing triggers. Views, virtual tables, their shadow tables, indexes, deferred-constraint definitions, and attached schemas are outside this operation. Column defaults remain literal metadata. Use an explicit schema or repository model for relationships declared elsewhere.

The intake requires SQLite 3.37 or newer. It supports a 64 MiB file, 2,048 catalog entries, 64 selected tables, 4,096 columns, and 4,096 foreign-key members. [SQLite catalog PRAGMAs](https://www.sqlite.org/pragma.html#pragma_table_list) · [Foreign-key semantics](https://www.sqlite.org/foreignkeys.html)

## Verified public catalog

The installed MCP client matched all 11 tables, 64 column records, and 11 foreign-key members in the published Chinook SQLite 1.4.5 snapshot. Its five-table dependency view reached a minimum fitted label size of 20.04 CSS px at 1,600 by 900 with zero clipped or undersized labels and zero observed connector crossings. The visible fan out from `Track` still uses a shared corridor. The original render's contrast estimate left technical compartments unassessed. [Chinook release](https://github.com/lerocha/chinook-database/releases/tag/v1.4.5)

![Installed Chromium render of the editable five-table Chinook catalog view](qualification/agent-first/chinook-sqlite-schema.png)

The scripted workflow saved and reopened its native diagram, then generated the same diagram in installed R and Python. Both PowerPoint files retained the four native connectors and their matching attachment pairs. A separate test revision added a column to a local copy of the database. Native reconciliation adopted the new source digest and column while preserving the reviewed table label and existing relationship IDs. To reproduce, pass the exact SQLite release asset and a fresh evidence directory to `python tools/verify_agent_sqlite_workflow.py INPUT OUTPUT` with the installed agent and preview extras.
