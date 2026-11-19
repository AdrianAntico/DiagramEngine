"""Read literal R package DESCRIPTION dependency declarations into a native diagram."""

from bisect import bisect_right
from collections import defaultdict
from hashlib import sha256
from itertools import accumulate
from pathlib import Path
import re
from typing import Literal, get_args

from . import Diagram, Edge, Node, _fail
from .params import EdgeParams, EdgeStyleParams, LayoutParams, NodeParams, NodeStyleParams, ThemeParams


RDependencyField = Literal["Depends", "Imports", "LinkingTo", "Suggests", "Enhances"]
_FIELDS = get_args(RDependencyField)
_FILE_LIMIT = 128
_FILE_BYTES = 128 * 1024
_DECLARATION_LIMIT = 4096
_NODE_LIMIT = 512
_ROOT_ENTRIES = 2048
_NAME_PATTERN = rb"[A-Za-z][A-Za-z0-9.]*[A-Za-z0-9]"
_VERSION_PATTERN = rb"[0-9]+(?:[.-][0-9]+)+"
_PACKAGE_NAME = re.compile(_NAME_PATTERN)
_PACKAGE_VERSION = re.compile(_VERSION_PATTERN)
_CLAUSE = re.compile(
    rb"(?P<name>" + _NAME_PATTERN + rb"|R)(?:[ \t\r\n]*\([ \t\r\n]*"
    rb"(?P<operator><=|>=|==|!=|<|>)[ \t\r\n]+(?P<version>" + _VERSION_PATTERN +
    rb"|r[0-9]+)[ \t\r\n]*\))?"
)


def _locations(root, files):
    if files is None:
        if (root / "DESCRIPTION").is_file():
            files = ["DESCRIPTION"]
        else:
            files = []
            for index, child in enumerate(root.iterdir()):
                if index >= _ROOT_ENTRIES:
                    _fail("R package source root exceeds 2,048 entries; supply explicit DESCRIPTION paths")
                if child.is_dir() and (child / "DESCRIPTION").is_file():
                    files.append(f"{child.name}/DESCRIPTION")
            files.sort()
    if (not isinstance(files, (list, tuple)) or not 1 <= len(files) <= _FILE_LIMIT or
            any(type(name) is not str or not name or "\x00" in name for name in files)):
        _fail("Choose 1 to 128 relative DESCRIPTION paths")
    selected = set()
    for item in files:
        relative = Path(item)
        if relative.is_absolute() or relative.anchor or ".." in relative.parts or relative.name != "DESCRIPTION":
            _fail("R package source files must be relative DESCRIPTION paths beneath the source root")
        target = (root / relative).resolve(strict=True)
        if not target.is_relative_to(root) or not target.is_file() or target in selected:
            _fail(f"R package source file must be a distinct DESCRIPTION beneath the source root: {item!r}")
        selected.add(target)
        yield relative.as_posix(), target


def _read_fields(raw, path, fields):
    if raw.startswith(b"\xef\xbb\xbf"):
        raw = raw[3:]
    if b"\x00" in raw:
        _fail(f"NUL byte in R DESCRIPTION file {path}")
    values = {}
    started = ended = False
    current = None
    for line_number, line in enumerate(raw.splitlines(keepends=True), 1):
        if not line.strip(b" \t\r\n"):
            ended = started
            continue
        if ended:
            _fail(f"R DESCRIPTION must contain one record: {path}:{line_number}")
        if line.startswith((b" ", b"\t")):
            if not started:
                _fail(f"R DESCRIPTION continuation has no field: {path}:{line_number}")
            if current is not None:
                values[current].append((line_number, line))
            continue
        key, separator, value = line.partition(b":")
        if not separator or not key or not key.isascii() or any(c <= 32 or c == 127 for c in key):
            _fail(f"Malformed R DESCRIPTION field: {path}:{line_number}")
        started = True
        name = key.decode("ascii")
        current = name if name in fields else None
        if current is not None:
            if current in values:
                _fail(f"Repeated R DESCRIPTION field {current}: {path}:{line_number}")
            values[current] = [(line_number, value)]
    return values


def _literal_value(fields, name, pattern, path):
    data = b"".join(line for _, line in fields.get(name, ())).strip(b" \t\r\n")
    if pattern.fullmatch(data) is None:
        _fail(f"Missing or invalid {name} in R DESCRIPTION file {path}")
    return data.decode("ascii")


def _declarations(lines, field, path):
    value = b"".join(line for _, line in lines)
    if not value.strip(b" \t\r\n"):
        return
    ends = list(accumulate(len(line) for _, line in lines))
    offset = 0
    for part in value.split(b","):
        literal = part.strip(b" \t\r\n")
        first = offset + len(part) - len(part.lstrip(b" \t\r\n"))
        # Empty entries can occur just after a trailing comma or during a continuation.
        start = lines[min(bisect_right(ends, first), len(lines) - 1)][0]
        match = _CLAUSE.fullmatch(literal)
        if match is None:
            _fail(f"Unsupported {field} declaration in R DESCRIPTION {path}:{start}")
        name, operator, version = (
            token.decode("ascii") if token is not None else None
            for token in (match["name"], match["operator"], match["version"])
        )
        if (name == "R" and (field != "Depends" or version is None) or
                version is not None and version.startswith("r") and name != "R"):
            _fail(f"Unsupported R runtime or revision constraint in {path}:{start}")
        end = lines[bisect_right(ends, first + len(literal) - 1)][0]
        yield {"package": name, "field": field, "operator": operator, "version": version,
               "literal": literal.decode("ascii"), "source_lines": [start, end]}
        offset += len(part) + 1


def _node_id(name):
    identity = f"r-package:{name}"
    return identity if len(identity) <= 96 else "r-package-sha256:" + sha256(name.encode("ascii")).hexdigest()


def ImportRPackageSource(
    source_root: str | Path,
    files: list[str] | tuple[str, ...] | None = None,
    *,
    fields: list[RDependencyField] | tuple[RDependencyField, ...] | None = None,
    include_uninspected: bool = True,
    id: str | int = "r-package-declarations",
    title: str = "R package dependencies",
) -> dict:
    """Read literal DESCRIPTION fields from a prepared package source directory.

    Select exact dependency categories. Each native edge represents one
    declared category between a package pair and keeps every stated constraint
    and source location. References without supplied DESCRIPTION files can be
    shown as explicitly uninspected nodes or held in the declaring node's metadata.
    """
    fields = _FIELDS if fields is None else fields
    if (not isinstance(fields, (list, tuple)) or not fields or
            any(type(field) is not str or field not in _FIELDS for field in fields) or
            len(set(fields)) != len(fields)):
        _fail("Choose distinct R dependency fields: Depends, Imports, LinkingTo, Suggests or Enhances")
    if type(include_uninspected) is not bool:
        _fail("R package include_uninspected must be boolean")
    records = {}
    count = 0
    selected = {"Package", "Version", *fields}
    try:
        root = Path(source_root).resolve(strict=True)
        if not root.is_dir():
            _fail("R package source root must be a directory")
        for relative, path in _locations(root, files):
            with path.open("rb") as input_file:
                raw = input_file.read(_FILE_BYTES + 1)
            if len(raw) > _FILE_BYTES:
                _fail(f"R DESCRIPTION exceeds 128 KiB: {relative}")
            values = _read_fields(raw, relative, selected)
            package = _literal_value(values, "Package", _PACKAGE_NAME, relative)
            version = _literal_value(values, "Version", _PACKAGE_VERSION, relative)
            if package in records:
                _fail(f"More than one R DESCRIPTION declares package {package!r}; choose a single release")
            dependencies = []
            for field in fields:
                for entry in _declarations(values.get(field, ()), field, relative):
                    dependencies.append(entry)
                    count += 1
                    if count > _DECLARATION_LIMIT:
                        _fail("R source exceeds 4,096 dependency declarations; choose fewer packages or fields")
            records[package] = ({"package": package, "version": version, "path": relative,
                                 "sha256": sha256(raw).hexdigest(), "bytes": len(raw)}, dependencies)
    except OSError as error:
        _fail(f"Could not read R DESCRIPTION source: {error.strerror or type(error).__name__}")

    confirmed = NodeStyleParams(fill="#18384C", color="#FFFFFF", border_color="#28516A", font_size=15, shadow=False)
    uninspected = NodeStyleParams(fill="#EFF3F6", color="#2E4C5D", border_color="#6E8494",
                                  border_style="dashed", font_size=14, shadow=False)
    styles = {
        "Depends": EdgeStyleParams(color="#234B82", width=1.9),
        "Imports": EdgeStyleParams(color="#367C7A", width=1.7),
        "LinkingTo": EdgeStyleParams(color="#926030", width=1.6),
        "Suggests": EdgeStyleParams(color="#607387", width=1.5, dash="dashed"),
        "Enhances": EdgeStyleParams(color="#71569C", width=1.5, dash="dotted"),
    }
    notes = defaultdict(list)
    evidence = defaultdict(list)
    references = {}
    for package, (_, declarations) in records.items():
        for entry in declarations:
            target = entry["package"]
            if target not in records and not include_uninspected:
                notes[package].append(entry)
                continue
            evidence[package, target, entry["field"]].append(entry)
            if target not in records and target not in references:
                references[target] = "r_runtime" if target == "R" else "uninspected_package"
                if len(records) + len(references) > _NODE_LIMIT:
                    _fail("R source exceeds 512 nodes; choose fewer fields or exclude uninspected references")
    nodes = [
        Node(_node_id(package), f"{package}\n{file['version']}",
             NodeParams=NodeParams(width=max(155, min(550, max(len(package), len(file["version"])) * 9 + 30)), height=67),
             NodeStyleParams=confirmed,
             metadata={"r_package": {"source_kind": "description", **file}, "unshown_dependencies": notes[package]})
        for package, (file, _) in records.items()
    ]
    nodes.extend(
        Node(_node_id(name), "R runtime" if reason == "r_runtime" else name,
             NodeParams=NodeParams(width=max(140, min(550, len(name) * 9 + 30)), height=54),
             NodeStyleParams=uninspected, metadata={"r_package": {"package": name, "source_kind": reason}})
        for name, reason in references.items()
    )
    edges = [
        Edge("r-declaration:" + sha256("\x00".join((source, target, field)).encode("ascii")).hexdigest(),
             _node_id(source), _node_id(target), field,
             EdgeParams=EdgeParams(direction="directed", routing="orthogonal", arrow_size=7),
             EdgeStyleParams=styles[field],
             metadata={"kind": "r-description-declaration", "field": field, "description": records[source][0],
                       "declarations": declarations})
        for (source, target, field), declarations in evidence.items()
    ]
    sources = [file for file, _ in records.values()]
    return Diagram(
        nodes, edges, id=id, title=title,
        ThemeParams=ThemeParams(mode="minimal-technical", background="#F2F6F8"),
        LayoutParams=LayoutParams(algorithm="elk-layered", direction="LR", gap=38, rank_gap=112, snap=False),
        metadata={"source": {"kind": "r-package-description", "files": sources, "fields": list(fields),
                             "include_uninspected": include_uninspected, "declarations": count},
                  "arrow_meaning": "The source DESCRIPTION declares the target in the displayed dependency field."},
    )
