"""Project a prepared SQLite snapshot's declared catalog into the native model."""

from collections import Counter, defaultdict
from contextlib import closing
from hashlib import sha256
from math import ceil, sqrt
import json
from os import fstat
from pathlib import Path
import sqlite3
from stat import S_ISREG
from tempfile import TemporaryDirectory
from unicodedata import east_asian_width

from . import Diagram, Edge, Node, _fail
from .params import EdgeParams, EdgeStyleParams, LayoutParams, NodeContentParams, NodeParams, NodeStyleParams, ThemeParams


_FILE_LIMIT = 64 * 1024 * 1024
_CATALOG_LIMIT = 2048
_TABLE_LIMIT = 64
_COLUMN_LIMIT = 4096
_FOREIGN_KEY_MEMBER_LIMIT = 4096
_VISIBLE_COLUMNS = 12
_ASCII_LOWER = str.maketrans("ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz")
_CATALOG_PRAGMAS = {"table_list", "table_xinfo", "foreign_key_list", "schema_version"}


def _sqlite_name(name):
    # SQLite identifier lookup folds ASCII only, so Unicode spellings can coexist.
    return name.translate(_ASCII_LOWER)


def _table_id(name):
    return "sqlite-table:" + sha256(name.encode("utf-8")).hexdigest()


def _fingerprint(info):
    return (info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns)


def _refuse_sidecars(path):
    for suffix in ("-wal", "-shm", "-journal"):
        neighbor = path.with_name(path.name + suffix)
        if neighbor.exists() or neighbor.is_symlink():
            _fail("SQLite snapshot has a journal sidecar; supply a closed single-file backup")


def _copy_snapshot(source, target):
    _refuse_sidecars(source)
    path_before = source.stat()
    digest = sha256()
    total = 0
    with source.open("rb") as existing, target.open("wb") as staged:
        before = fstat(existing.fileno())
        if not S_ISREG(before.st_mode) or before.st_size > _FILE_LIMIT:
            _fail("SQLite input must be a regular prepared database file of at most 64 MiB")
        if existing.read(16) != b"SQLite format 3\x00":
            _fail("SQLite input must be a prepared format-3 database file")
        existing.seek(0)
        for block in iter(lambda: existing.read(1 << 20), b""):
            total += len(block)
            if total > _FILE_LIMIT:
                _fail("SQLite snapshot exceeds 64 MiB")
            digest.update(block)
            staged.write(block)
        after = fstat(existing.fileno())
    if total != before.st_size or _fingerprint(before) != _fingerprint(after) or (
        _fingerprint(after) != _fingerprint(path_before) or _fingerprint(path_before) != _fingerprint(source.stat())
    ):
        _fail("SQLite snapshot changed during intake; supply a closed single-file backup")
    _refuse_sidecars(source)
    return digest.hexdigest(), total


def _catalog_only(action, name, argument, database, trigger):
    if action == sqlite3.SQLITE_PRAGMA and name in _CATALOG_PRAGMAS and database == "main" and trigger is None:
        return sqlite3.SQLITE_OK
    return sqlite3.SQLITE_DENY


def _pragma_for(pragma, table):
    # PRAGMA arguments do not accept parameters. Quote the catalog name as one literal.
    return f"PRAGMA main.{pragma}('" + table.replace("'", "''") + "')"


def _rows(db, query, limit, kind):
    result = db.execute(query).fetchmany(limit + 1)
    if len(result) > limit:
        _fail(f"SQLite {kind} exceeds its intake limit; use a smaller schema or table selection")
    return result


def _read_catalog(snapshot, requested):
    with closing(sqlite3.connect(snapshot.as_uri() + "?mode=ro&immutable=1", uri=True, timeout=0)) as db:
        db.execute("PRAGMA trusted_schema = OFF")
        db.execute("PRAGMA query_only = ON")
        db.set_authorizer(_catalog_only)
        steps = 0

        def progress():
            nonlocal steps
            steps += 1
            return steps > 1000

        db.set_progress_handler(progress, 1000)
        catalog = {
            _sqlite_name(row[1]): row for row in _rows(db, "PRAGMA main.table_list", _CATALOG_LIMIT, "catalog")
            if row[0] == "main" and not _sqlite_name(row[1]).startswith("sqlite_")
        }
        ordinary = sorted((row[1] for row in catalog.values() if row[2] == "table"), key=_sqlite_name)
        selected = ordinary if requested is None else []
        if requested is not None:
            for name in requested:
                row = catalog.get(_sqlite_name(name))
                if row is None or row[2] != "table":
                    _fail(f"SQLite selection must name an ordinary table in the main schema: {name!r}")
                selected.append(row[1])
        if not 1 <= len(selected) <= _TABLE_LIMIT:
            _fail("Choose 1 to 64 ordinary SQLite tables; name the desired tables for a larger schema")

        tables = {}
        column_budget, member_budget = _COLUMN_LIMIT, _FOREIGN_KEY_MEMBER_LIMIT
        for table in selected:
            columns = _rows(db, _pragma_for("table_xinfo", table), column_budget, "column count")
            members = _rows(db, _pragma_for("foreign_key_list", table), member_budget, "foreign key member count")
            column_budget -= len(columns)
            member_budget -= len(members)
            table_row = catalog[_sqlite_name(table)]
            if len(columns) != table_row[3]:
                _fail(f"SQLite table catalog and column list disagree for {table!r}")
            by_key = defaultdict(list)
            for member in members:
                by_key[member[0]].append(member)
            tables[_sqlite_name(table)] = {
                "name": table,
                "without_rowid": bool(table_row[4]),
                "strict": bool(table_row[5]),
                "columns": [
                    dict(cid=cid, name=name, declared_type=kind, not_null=bool(required), default_sql=default,
                         primary_key_rank=rank, hidden=hidden)
                    for cid, name, kind, required, default, rank, hidden in columns
                ],
                "foreign_keys": [sorted(items, key=lambda member: member[1]) for items in by_key.values()],
            }
        return tables, catalog, db.execute("PRAGMA main.schema_version").fetchone()[0]


def _show(value, maximum):
    value = " ".join(value.split())
    return value if len(value) <= maximum else value[:maximum - 1] + "…"


def _column_line(column, foreign_columns):
    name = column["name"]
    rank = column["primary_key_rank"]
    roles = [f"PK{rank}"] if rank else []
    if _sqlite_name(name) in foreign_columns:
        roles.append("FK")
    if column["hidden"] in (2, 3):
        roles.append("generated")
    prefix = f"{'/'.join(roles)}  " if roles else ""
    return _show(f"{prefix}{name}  ·  {column['declared_type'] or 'untyped'}", 50)


def _resolve_key(members, target, catalog):
    if target is None:
        row = catalog.get(_sqlite_name(members[0][2]))
        reason = ("different_table_scope" if row is not None and row[2] == "table" else
                  "unsupported_parent" if row is not None else "missing_parent_table")
        return None, reason
    declared = [row[4] for row in members]
    if all(column is None for column in declared):
        primary_key = sorted((c for c in target["columns"] if c["primary_key_rank"]),
                             key=lambda column: column["primary_key_rank"])
        if len(primary_key) != len(members):
            return None, "implicit_primary_key_length_mismatch"
        return [c["name"] for c in primary_key], None
    parent_columns = {_sqlite_name(column["name"]): column["name"] for column in target["columns"]}
    if any(column is None or _sqlite_name(column) not in parent_columns for column in declared):
        return None, "missing_parent_column"
    return [parent_columns[_sqlite_name(column)] for column in declared], None


def _space_table_cards(nodes):
    # The constructor's general fallback grid assumes fixed-size shapes.
    # Assign variable-size schema cards real space before they reach the editor.
    if not nodes:
        return
    columns = ceil(sqrt(len(nodes)))
    geometries = [node["NodeParams"] for node in nodes]
    widths = [max(geometry["width"] for geometry in geometries[column::columns])
              for column in range(columns)]
    left = [0]
    for width in widths[:-1]:
        left.append(left[-1] + width + 58)
    top = 0
    for start in range(0, len(geometries), columns):
        row = geometries[start:start + columns]
        for column, geometry in enumerate(row):
            geometry.update(x=left[column], y=top)
        top += max(geometry["height"] for geometry in row) + 58


def ImportSQLiteSchema(
    path: str | Path,
    tables: list[str] | tuple[str, ...] | None = None,
    *,
    id: str | int = "sqlite-schema",
    title: str | None = None,
) -> dict:
    """Read declared columns and foreign keys from a prepared SQLite snapshot.

    Select full table names or import every ordinary table. A connector goes
    from the declaring child to its selected parent. The native metadata
    carries exact catalog facts and unresolved or out-of-scope declarations.
    """
    if sqlite3.sqlite_version_info < (3, 37):
        _fail("SQLite schema intake requires SQLite 3.37 or newer")
    if tables is not None and (
        not isinstance(tables, (list, tuple)) or not 1 <= len(tables) <= _TABLE_LIMIT or
        any(type(name) is not str or not name or "\x00" in name for name in tables) or
        len({_sqlite_name(name) for name in tables}) != len(tables)
    ):
        _fail("Choose 1 to 64 distinct SQLite table names")
    try:
        source = Path(path).resolve(strict=True)
        if not source.is_file():
            _fail("SQLite input must be a regular prepared database file")
        with TemporaryDirectory(prefix="diagramengine-sqlite-") as folder:
            snapshot = Path(folder) / "snapshot.sqlite"
            digest, size = _copy_snapshot(source, snapshot)
            selected, catalog, version = _read_catalog(snapshot, tables)
    except OSError as error:
        _fail(f"Could not read a prepared SQLite snapshot: {error.strerror or type(error).__name__}")
    except (sqlite3.DatabaseError, UnicodeDecodeError):
        _fail("Could not read a complete SQLite schema from the prepared snapshot")

    nodes, edges = [], []
    style = NodeStyleParams(fill="#FFFFFF", color="#152B3C", border_color="#33777B",
                            border_width=1.6, font_size=14, shadow=False)
    edge_style = EdgeStyleParams(color="#477B8B", width=1.6, opacity=.88)
    for record in selected.values():
        name = record["name"]
        foreign_keys = record["foreign_keys"]
        foreign_columns = {_sqlite_name(member[3]) for members in foreign_keys for member in members}
        unresolved = []
        occurrences = Counter()
        for members in foreign_keys:
            key_id, _, declared_parent, _, _, on_update, on_delete, match = members[0]
            target = selected.get(_sqlite_name(declared_parent))
            parent_columns, reason = _resolve_key(members, target, catalog)
            declaration = {
                "foreign_key_id": key_id, "declared_parent": declared_parent,
                "on_update": on_update, "on_delete": on_delete, "match": match,
                "columns": [
                    dict(sequence=row[1], child=row[3], parent_declared=row[4],
                         parent=None if parent_columns is None else parent_columns[index])
                    for index, row in enumerate(members)
                ],
            }
            if reason is not None:
                unresolved.append({**declaration, "reason": reason})
                continue
            target_name = target["name"]
            signature = (name, target_name, tuple((row[3], column) for row, column in zip(members, parent_columns)))
            occurrences[signature] += 1
            identity = "sqlite-fk:" + sha256(json.dumps((signature, occurrences[signature]), ensure_ascii=True)
                                              .encode("ascii")).hexdigest()
            edges.append(Edge(identity, _table_id(name), _table_id(target_name),
                              EdgeParams=EdgeParams(direction="directed", routing="orthogonal"),
                              EdgeStyleParams=edge_style,
                              metadata={"kind": "sqlite-foreign-key", "sqlite": declaration}))
        columns = record["columns"]
        label = _show(name, 48)
        lines = [_column_line(column, foreign_columns) for column in columns[:_VISIBLE_COLUMNS]]
        remaining = len(columns) - len(lines)
        footer = f"{remaining} more columns in source metadata" if remaining else ""
        width = max(220, max(sum(16 if east_asian_width(character) in ("F", "W") else 10
                                 for character in line) for line in [label, footer, *lines]) + 36)
        height = 58 + 22 * len(lines) + (38 if footer else 0)
        nodes.append(Node(
            _table_id(name), label,
            NodeParams=NodeParams(shape="rectangle", width=width, height=max(100, height)),
            NodeStyleParams=style,
            NodeContentParams=NodeContentParams(kind="erd-entity", details="\n".join(lines), footer=footer),
            metadata={"sqlite": {key: value for key, value in record.items() if key != "foreign_keys"},
                      "unresolved_foreign_keys": unresolved},
        ))
    _space_table_cards(nodes)
    return Diagram(
        nodes, edges, id=id, title=title if title is not None else f"{source.stem} · SQLite schema",
        ThemeParams=ThemeParams(mode="minimal-technical", background="#F2F6F8"),
        LayoutParams=LayoutParams(algorithm="elk-layered", direction="LR", gap=38, rank_gap=105, snap=False),
        metadata={
            "source": {"kind": "sqlite-schema", "sha256": digest, "bytes": size, "schema": "main",
                       "schema_version": version, "tables": [record["name"] for record in selected.values()],
                       "catalog_table_count": sum(row[2] == "table" for row in catalog.values())},
            "arrow_meaning": "The child table declares a foreign key referencing the parent table.",
        },
    )
