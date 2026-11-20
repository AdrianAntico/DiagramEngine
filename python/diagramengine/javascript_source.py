"""Record local JavaScript and TypeScript dependency declarations without loading them."""
from collections import defaultdict
from hashlib import sha256
from math import ceil, isqrt
import os
from pathlib import Path, PurePosixPath
from typing import Literal

from . import Diagram, Edge, Node, _fail
from .params import EdgeParams, EdgeStyleParams, LayoutParams, NodeParams, NodeStyleParams, ThemeParams


JavaScriptResolution = Literal["explicit", "typescript"]
_DIALECTS = {
    ".js": "javascript", ".jsx": "javascript", ".mjs": "javascript", ".cjs": "javascript",
    ".ts": "typescript", ".mts": "typescript", ".cts": "typescript", ".tsx": "tsx",
}
_TS_SUFFIXES = (".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs")
_TS_SUBSTITUTIONS = {".js": (".ts", ".tsx"), ".jsx": (".tsx",), ".mjs": (".mts",), ".cjs": (".cts",)}
_SKIP = {"node_modules", "dist", "build", "coverage"}
_FILE_LIMIT, _DIRECTORY_LIMIT = 512, 2048
_FILE_BYTES, _TOTAL_BYTES = 1_000_000, 24_000_000
_DECLARATION_LIMIT = 8_000


def _regular_local(path, kind):
    try:
        actual = path.resolve(strict=True)
        exists = actual.is_dir() if kind == "directory" else actual.is_file()
    except (OSError, RuntimeError, ValueError):
        exists = False
    if not exists or actual != path or str(actual).startswith(("//", "\\\\")):
        _fail(f"Choose a regular local JavaScript source {kind} without redirected paths")


def _source_files(root, files):
    if files is None:
        paths = []

        def unreadable(error):
            _fail(f"Cannot visit JavaScript source directory: {error.strerror}")

        for count, (folder, directories, names) in enumerate(os.walk(root, followlinks=False, onerror=unreadable), 1):
            if count > _DIRECTORY_LIMIT:
                _fail("JavaScript discovery exceeds 2,048 directories; supply explicit files")
            base = Path(folder)
            directories[:] = [
                name for name in sorted(directories)
                if not name.startswith(".") and name not in _SKIP and (base / name).resolve() == base / name
            ]
            for name in names:
                if not name.startswith(".") and Path(name).suffix in _DIALECTS:
                    paths.append((base / name).relative_to(root))
                    if len(paths) > _FILE_LIMIT:
                        _fail("JavaScript source exceeds 512 files; supply a smaller source root or explicit files")
    else:
        if not isinstance(files, (list, tuple)) or not 1 <= len(files) <= _FILE_LIMIT:
            _fail("Choose an explicit list or tuple of 1 to 512 relative JavaScript and TypeScript paths")
        try:
            paths = [Path(file) for file in files]
        except (TypeError, ValueError):
            _fail("Choose relative JavaScript and TypeScript file paths")
    if not paths:
        _fail("No JavaScript or TypeScript source files in the selected scope")
    if any(path.anchor or path.suffix not in _DIALECTS or
           any(part == ".." or ":" in part or any(ord(char) < 32 for char in part) for part in path.parts)
           for path in paths):
        _fail("Use relative JavaScript and TypeScript paths inside source_root")
    if len(set(paths)) != len(paths):
        _fail("JavaScript source file paths must be distinct")
    return sorted(paths, key=Path.as_posix)


def _parsers(dialects):
    try:
        from tree_sitter import Language, Parser
        import tree_sitter_javascript
        import tree_sitter_typescript
    except ImportError:
        _fail("Install diagramengine[javascript-source] to parse JavaScript and TypeScript")
    languages = {"javascript": tree_sitter_javascript.language, "typescript": tree_sitter_typescript.language_typescript,
                 "tsx": tree_sitter_typescript.language_tsx}
    return {kind: Parser(Language(languages[kind]())) for kind in dialects}


def _span(node):
    return {
        "line": node.start_point.row + 1, "end_line": node.end_point.row + 1,
        "utf8_column": node.start_point.column, "utf8_end_column": node.end_point.column,
        "byte_start": node.start_byte, "byte_end": node.end_byte,
    }


def _source_text(data, node):
    return data[node.start_byte:node.end_byte].decode("utf-8")


def _type_usage(node):
    if any(child.type == "type" and not child.is_named for child in node.children):
        return "type"
    clause = next((child for child in node.named_children if child.type in ("import_clause", "export_clause")), None)
    if clause is None:
        return "value"
    if clause.type == "import_clause":
        children = [child for child in clause.named_children if child.type != "comment"]
        if len(children) != 1 or children[0].type != "named_imports":
            return "value"
        clause = children[0]
    specifiers = [child for child in clause.named_children if child.type in ("import_specifier", "export_specifier")]
    type_count = sum(any(token.type == "type" and not token.is_named for token in child.children)
                     for child in specifiers)
    return ("type" if type_count == len(specifiers) else "mixed") if type_count else "value"


def _literal(data, node, kind, value, reason=None, usage=None):
    record = {"kind": kind, **_span(node)}
    if usage is not None:
        record["usage"] = usage
    if value is not None and value.type == "string":
        literal = _source_text(data, value)
        record.update(raw_specifier=literal, specifier_span=_span(value))
        if "\\" in literal:
            reason = reason or "escaped_specifier"
        else:
            record["specifier"] = literal[1:-1]
    if reason is not None:
        record["reason"] = reason
    return record


def _declarations(parser, data, path, remaining):
    root = parser.parse(data).root_node
    stack, declarations = [root], []
    while stack:
        node = stack.pop()
        if node.is_error or node.is_missing:
            _fail(f"Cannot parse JavaScript or TypeScript source {path} at line {node.start_point.row + 1}")
        record = None
        if node.type in ("import_statement", "export_statement"):
            value = node.child_by_field_name("source")
            if value is not None:
                kind = "import" if node.type == "import_statement" else "reexport"
                nested = "non_top_level_statement" if node.parent.type != "program" else None
                record = _literal(data, node, kind, value, nested, _type_usage(node))
            elif node.type == "import_statement":
                clause = next((child for child in node.named_children if child.type == "import_require_clause"), None)
                if clause is not None:
                    record = _literal(data, node, "import-require", clause.child_by_field_name("source"),
                                      "require_resolution_unsupported")
        elif node.type == "call_expression":
            called = node.child_by_field_name("function")
            arguments = node.child_by_field_name("arguments")
            if called is not None and arguments is not None:
                dynamic = called.type == "import"
                require = called.type == "identifier" and _source_text(data, called) == "require"
                if dynamic or require:
                    first = next((child for child in arguments.named_children if child.type != "comment"), None)
                    record = _literal(data, node, "import-call" if dynamic else "require-call", first,
                                      "import_call_unresolved" if dynamic else "require_resolution_unsupported")
        if record is not None:
            declarations.append(record)
            if len(declarations) > remaining:
                _fail("JavaScript source exceeds 8,000 recorded declarations")
        stack.extend(reversed(node.children))
    if root.has_error:
        _fail(f"Cannot parse JavaScript or TypeScript source {path}")
    return declarations


def _relative_to_source(source, specifier):
    parts = list(PurePosixPath(source).parts[:-1])
    for part in specifier.split("/"):
        if part == "..":
            if not parts:
                return None
            parts.pop()
        elif part != ".":
            parts.append(part)
    return PurePosixPath(*parts)


def _resolve(record, source, selected, resolution):
    if "reason" in record:
        return None, record
    literal = record["specifier"]
    if not literal.startswith(("./", "../")):
        return None, {**record, "reason": "non_relative_specifier"}
    if any(char in literal for char in ("?", "#", "%", ":")) or "//" in literal or literal.endswith("/"):
        return None, {**record, "reason": "unsupported_relative_url_syntax"}
    relative = _relative_to_source(source, literal)
    if relative is None:
        return None, {**record, "reason": "relative_path_outside_source_root"}
    exact = relative.as_posix()
    if exact in selected:
        return exact, {**record, "matched_path": exact, "resolution": "literal_relative_path"}
    if resolution == "typescript":
        suffix = relative.suffix
        if suffix in _TS_SUBSTITUTIONS:
            proposals = [relative.with_suffix(extension) for extension in _TS_SUBSTITUTIONS[suffix]]
        elif not suffix and relative.name:
            proposals = [relative.with_name(relative.name + extension) for extension in _TS_SUFFIXES]
            proposals.extend(relative / ("index" + extension) for extension in _TS_SUFFIXES)
        else:
            proposals = []
        matches = sorted(path.as_posix() for path in proposals if path.as_posix() in selected)
        if len(matches) == 1:
            return matches[0], {**record, "matched_path": matches[0], "resolution": "typescript_source_convention"}
        if matches:
            return None, {**record, "reason": "ambiguous_relative_candidates", "candidates": matches}
    return None, {**record, "reason": "relative_module_outside_selected_source"}


def _identity(kind, *paths):
    return f"js-{kind}:" + sha256("\0".join(paths).encode("utf-8")).hexdigest()


def _diagram(records, source_metadata, id, title, resolution):
    groups, modules, edges = [], [], []
    by_directory = defaultdict(list)
    for path in records:
        by_directory[PurePosixPath(path).parent.as_posix()].append(path)
    node_style = NodeStyleParams(fill="#f7fbfa", border_color="#639b99", color="#163e47", font_size=15, shadow=False)
    group_style = NodeStyleParams(fill="#e8f4f1", border_color="#509496", color="#163e47", font_size=18, shadow=False)
    connector = EdgeParams(direction="directed", routing="orthogonal", arrow_size=7)
    solid = EdgeStyleParams(color="#418284", width=1.6, opacity=.91)
    type_only = EdgeStyleParams(color="#61528a", width=1.4, opacity=.88, dash="dashed")
    links = defaultdict(list)
    group_x = 0
    for directory, paths in by_directory.items():
        columns = max(ceil(len(paths) / 40), min(8, 1 + isqrt(len(paths) - 1)))
        width = 48 + 240 * columns
        group_id = _identity("directory", directory)
        groups.append(Node(group_id, "Source root" if directory == "." else directory,
                           NodeParams(x=group_x, y=0, width=width, height=72 + 92 * ceil(len(paths) / columns),
                                      shape="group"),
                           group_style, metadata={"source_directory": directory}))
        group_x += width + 48
        for index, path in enumerate(paths):
            file = records[path]
            unlinked = []
            for item in file["declarations"]:
                target, evidence = _resolve(item, path, records, resolution)
                if target == path:
                    evidence = {**evidence, "reason": "same_module"}
                    target = None
                if target is None:
                    unlinked.append(evidence)
                else:
                    links[path, target].append(evidence)
            row, column = divmod(index, columns)
            modules.append(Node(_identity("module", path), PurePosixPath(path).name,
                                NodeParams(x=24 + column * 240, y=52 + row * 92, width=216, height=58, parent=group_id),
                                node_style, metadata={"source_path": path, "source_sha256": file["sha256"],
                                                      "source_dialect": file["dialect"], "unlinked_declarations": unlinked}))
    for (start, end), items in sorted(links.items()):
        edge_style = type_only if all(item["usage"] == "type" for item in items) else solid
        edges.append(Edge(_identity("import", start, end), _identity("module", start), _identity("module", end),
                          EdgeParams=connector, EdgeStyleParams=edge_style,
                          metadata={"kind": "javascript-module-declaration", "declarations": items}))
    return Diagram([*groups, *modules], edges, id=id, title=title, ThemeParams=ThemeParams(mode="minimal-technical"),
                   LayoutParams=LayoutParams(algorithm="elk-layered", direction="LR", fit_groups=True, snap=False,
                                             gap=48, rank_gap=76, padding=24, header=38),
                   metadata={"source": source_metadata,
                             "arrow_meaning": "This file imports or re-exports from the linked selected source file."})


def ImportJavaScriptSource(
    source_root: str | os.PathLike,
    files: list[str | os.PathLike] | tuple[str | os.PathLike, ...] | None = None,
    *,
    resolution: JavaScriptResolution = "explicit",
    id: str | int = "javascript-source-imports",
    title: str = "JavaScript and TypeScript declarations",
) -> dict:
    """Create a native dependency view from literal ESM import and re-export declarations.

    The default links explicitly named relative source files. Opt into
    `resolution="typescript"` for a unique selected source convention match.
    Keep unresolved declarations and exact byte ranges as review evidence.
    This operation never loads, evaluates, compiles, or installs project code.
    """
    if resolution not in ("explicit", "typescript"):
        _fail("JavaScript resolution must be explicit or typescript")
    try:
        root = Path(os.path.abspath(source_root))
    except (TypeError, ValueError):
        _fail("Choose a local JavaScript or TypeScript source directory")
    _regular_local(root, "directory")
    paths = _source_files(root, files)
    parsers = _parsers({_DIALECTS[path.suffix] for path in paths})
    records = {}
    nbytes = count = 0
    for relative in paths:
        path, name = root / relative, relative.as_posix()
        _regular_local(path, "file")
        try:
            with path.open("rb") as file:
                data = file.read(_FILE_BYTES + 1)
            data.decode("utf-8")
        except (OSError, UnicodeError):
            _fail(f"Cannot read UTF-8 JavaScript or TypeScript source {name}")
        nbytes += len(data)
        if len(data) > _FILE_BYTES or nbytes > _TOTAL_BYTES:
            _fail("JavaScript source exceeds the 1 MB per-file or 24 MB total limit")
        if b"\x00" in data:
            _fail(f"NUL bytes are unsupported in JavaScript or TypeScript source {name}")
        dialect = _DIALECTS[path.suffix]
        declarations = _declarations(parsers[dialect], data, name, _DECLARATION_LIMIT - count)
        count += len(declarations)
        records[name] = {"sha256": sha256(data).hexdigest(), "dialect": dialect, "declarations": declarations}
    digest = "\n".join(f"{name}\0{item['sha256']}" for name, item in records.items())
    metadata = {"kind": "javascript-static-imports", "sha256": sha256(digest.encode()).hexdigest(),
                "files": len(records), "declarations": count, "resolution": resolution}
    return _diagram(records, metadata, id, title, resolution)
