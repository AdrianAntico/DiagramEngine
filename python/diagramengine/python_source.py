"""Build a native diagram from literal imports in a bounded Python source tree."""
import ast
from collections import defaultdict
from hashlib import sha256
from math import ceil, isqrt
import os
from pathlib import Path
import re

from . import Diagram, Edge, Node, _fail
from .params import EdgeParams, EdgeStyleParams, LayoutParams, NodeParams, NodeStyleParams, ThemeParams


_FILE_LIMIT = 512
_FILE_BYTES = 1_000_000
_TOTAL_BYTES = 24_000_000
_DECLARATION_LIMIT = 8_000
_DIRECTORY_LIMIT = 2_048
_GENERATED_DIRECTORIES = {"__pycache__", "build", "dist", "node_modules", "venv"}
_LEXICAL_SCOPES = (
    ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef, ast.If, ast.For,
    ast.AsyncFor, ast.While, ast.Try, ast.With, ast.AsyncWith, ast.Match,
)
if hasattr(ast, "TryStar"):
    _LEXICAL_SCOPES += (ast.TryStar,)


def _is_module(path):
    return path.suffix == ".py" and path.stem.isidentifier() and all(
        part.isidentifier() for part in path.parts[:-1]
    )


def _source_files(root, files):
    if files is None:
        found = []

        def unreadable(error):
            _fail(f"Cannot visit Python source directory: {error.strerror}")

        for count, (folder, directories, names) in enumerate(
            os.walk(root, followlinks=False, onerror=unreadable), 1
        ):
            if count > _DIRECTORY_LIMIT:
                _fail("Python discovery exceeds 2,048 directories; supply explicit files")
            base = Path(folder)
            directories[:] = [
                name for name in sorted(directories)
                if name.isidentifier() and name not in _GENERATED_DIRECTORIES
                and (base / name).resolve() == base / name
            ]
            for name in names:
                path = (base / name).relative_to(root)
                if _is_module(path):
                    found.append(path)
                    if len(found) > _FILE_LIMIT:
                        _fail("Python source exceeds 512 files; supply a smaller import root or files")
    else:
        if not isinstance(files, (list, tuple)):
            _fail("files must be an explicit list or tuple of relative Python module paths")
        if len(files) > _FILE_LIMIT:
            _fail("Choose 1 to 512 Python source files")
        found = [Path(file) for file in files]
    if not found or len(found) > _FILE_LIMIT:
        _fail("Choose 1 to 512 Python source files")
    if any(path.anchor or not _is_module(path) for path in found):
        _fail("Use relative .py paths with importable Python module names")
    if len(set(found)) != len(found):
        _fail("Python source file paths must be distinct")
    return sorted(found, key=Path.as_posix)


class _Imports(ast.NodeVisitor):
    def __init__(self, remaining):
        self.scopes = []
        self.declarations = []
        self.remaining = remaining

    def generic_visit(self, statement):
        if isinstance(statement, _LEXICAL_SCOPES):
            scope = {"kind": type(statement).__name__, "line": statement.lineno}
            if hasattr(statement, "name"):
                scope["name"] = statement.name
            self.scopes.append(scope)
            super().generic_visit(statement)
            self.scopes.pop()
        else:
            super().generic_visit(statement)

    def _add(self, statement, module, level, members, kind):
        self.remaining -= len(members)
        if self.remaining < 0:
            _fail("Python source exceeds 8,000 literal import names")
        self.declarations.append({
            "kind": kind, "module": module, "level": level, "members": members,
            "line": statement.lineno, "end_line": statement.end_lineno,
            "utf8_column": statement.col_offset, "utf8_end_column": statement.end_col_offset,
            "lexical_scopes": list(self.scopes),
        })

    def visit_Import(self, statement):
        for member in statement.names:
            self._add(statement, member.name, 0, [{"name": member.name, "alias": member.asname}], "import")

    def visit_ImportFrom(self, statement):
        members = [{"name": member.name, "alias": member.asname} for member in statement.names]
        self._add(statement, statement.module or "", statement.level, members, "from")


def _resolve(declaration, package, modules, own_name):
    level = declaration["level"]
    literal = declaration["module"]
    if declaration["kind"] == "from" and level == 0 and literal == "__future__":
        return None, {**declaration, "reason": "compiler_directive"}
    if level and level > len(package):
        return None, {**declaration, "reason": "relative_base_outside_source_root"}
    prefix = package[:len(package) - level + 1] if level else ()
    name = ".".join((*prefix, *literal.split("."))) if literal else ".".join(prefix)
    result = {**declaration, "resolved_name": name}
    if declaration["kind"] == "from":
        candidates = [f"{name}.{member['name']}" for member in declaration["members"]]
        result["local_member_candidates"] = [candidate for candidate in candidates if candidate in modules]
    if name == own_name:
        return None, {**result, "reason": "same_module"}
    if name not in modules:
        return None, {**result, "reason": "module_outside_selected_source"}
    return name, result


def _identity(kind, text):
    visible = f"py-{kind}:{text.replace('/', ':')}"
    if re.fullmatch("[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}", visible):
        return visible
    return f"py-{kind}:" + sha256(text.encode("utf-8")).hexdigest()


def ImportPythonSource(
    source_root: str | os.PathLike,
    files: list[str | os.PathLike] | tuple[str | os.PathLike, ...] | None = None,
    *,
    id: str = "python-source-imports",
    title: str = "Python module imports",
) -> dict:
    """Read a Python import root into a native diagram without executing source.

    Provide the directory Python would add to its module path, such as a
    repository's src directory. Optional files select explicit relative .py
    paths. A link records the module written in a literal import or from-clause
    when that module has exactly one selected file. Potential member submodules,
    unresolved declarations and lexical contexts stay as evidence. No import
    search, dynamic call resolution, environment inspection or execution runs.
    """
    root = Path(source_root).resolve(strict=True)
    if not root.is_dir():
        _fail("source_root must be a Python import directory")
    paths = _source_files(root, files)
    paths_by_module = {}
    modules = {}
    files_by_directory = defaultdict(list)
    source_bytes = declaration_count = 0
    remaining = _DECLARATION_LIMIT
    for relative in paths:
        path = root / relative
        if path.resolve() != path or not path.is_file():
            _fail(f"Choose a regular local source file without links: {relative.as_posix()}")
        package = relative.parts[:-1]
        if not package and relative.stem == "__init__":
            _fail("Choose the parent import directory for an __init__.py package")
        module = ".".join(package if relative.stem == "__init__" else (*package, relative.stem))
        if module in paths_by_module:
            _fail(f"More than one selected source file defines module {module}")
        paths_by_module[module] = relative.as_posix()
        with path.open("rb") as file:
            data = file.read(_FILE_BYTES + 1)
        source_bytes += len(data)
        if len(data) > _FILE_BYTES or source_bytes > _TOTAL_BYTES:
            _fail("Python source exceeds the 1 MB per file or 24 MB total limit")
        visitor = _Imports(remaining)
        try:
            visitor.visit(ast.parse(data, filename=relative.as_posix()))
        except SyntaxError as error:
            _fail(f"Cannot parse Python source {relative.as_posix()} at line {error.lineno}: {error.msg}")
        except RecursionError:
            _fail(f"Python source nesting exceeds the parser limit: {relative.as_posix()}")
        declaration_count += len(visitor.declarations)
        remaining = visitor.remaining
        modules[module] = {
            "source_path": relative.as_posix(), "source_sha256": sha256(data).hexdigest(),
            "package": package, "declarations": visitor.declarations,
        }
        files_by_directory[relative.parent.as_posix()].append(module)

    folders, nodes, edges = [], [], []
    module_style = NodeStyleParams(
        fill="#f7fafc", border_color="#7b9cb0", color="#183b53", font_size=14, shadow=False,
    )
    group_style = NodeStyleParams(
        fill="#ebf4f8", border_color="#698ca4", color="#183b53", font_size=17, shadow=False,
    )
    edge_style = EdgeStyleParams(color="#47799a", width=1.4, opacity=.82)
    links = defaultdict(list)
    x = 0
    for directory, members in files_by_directory.items():
        columns = max(ceil(len(members) / 40), min(8, 1 + isqrt(len(members) - 1)))
        width = 36 + 224 * columns
        group_id = _identity("dir", directory)
        folders.append(Node(
            group_id, directory if directory != "." else "Import root",
            NodeParams=NodeParams(x=x, y=0, width=width, height=64 + 80 * ceil(len(members) / columns), shape="group"),
            NodeStyleParams=group_style, metadata={"source_directory": directory},
        ))
        x += width + 40
        for index, module in enumerate(members):
            item = modules[module]
            unlinked = []
            for declaration in item["declarations"]:
                target, evidence = _resolve(declaration, item["package"], paths_by_module, module)
                if target is None:
                    unlinked.append(evidence)
                else:
                    links[module, target].append(evidence)
            row, column = divmod(index, columns)
            nodes.append(Node(
                _identity("module", item["source_path"]), Path(item["source_path"]).name,
                NodeParams=NodeParams(x=24 + 224 * column, y=48 + 80 * row, width=196, height=52, parent=group_id),
                NodeStyleParams=module_style, metadata={
                    "module": module, "source_path": item["source_path"], "source_sha256": item["source_sha256"],
                    "unlinked_imports": unlinked,
                },
            ))
    for (source, target), evidence in sorted(links.items()):
        start, end = paths_by_module[source], paths_by_module[target]
        edges.append(Edge(
            _identity("import", f"{start}\n{end}"), _identity("module", start), _identity("module", end),
            EdgeParams=EdgeParams(direction="directed", routing="orthogonal", arrow_size=7),
            EdgeStyleParams=edge_style, metadata={"kind": "python-module-import", "declarations": evidence},
        ))
    revision = "\n".join(f"{item['source_path']}\0{item['source_sha256']}" for item in modules.values())
    return Diagram(
        [*folders, *nodes], edges, id=id, title=title,
        ThemeParams=ThemeParams(mode="minimal-technical"),
        LayoutParams=LayoutParams(algorithm="elk-layered", direction="LR", gap=42, rank_gap=66,
                                  fit_groups=True, snap=False, padding=24, header=36),
        metadata={
            "source": {"kind": "python-static-imports", "sha256": sha256(revision.encode("utf-8")).hexdigest(),
                       "files": len(paths), "declarations": declaration_count},
            "arrow_meaning": "The source file declares an import of the target module.",
        },
    )
