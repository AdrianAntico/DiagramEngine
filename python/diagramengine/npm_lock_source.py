"""Build native dependency diagrams from static npm lockfile observations."""
from collections import defaultdict, deque
from dataclasses import dataclass
from hashlib import sha256
from math import ceil, isfinite
import json
from pathlib import Path
import re
import stat

from . import Diagram, Edge, Node, _fail
from .params import EdgeParams, EdgeStyleParams, LayoutParams, NodeParams, NodeStyleParams, ThemeParams


_MAX_BYTES = 16 * 1024 * 1024
_MAX_RECORDS = 30_000
_MAX_NODES = 256
_MAX_EDGES = 1_200
_MAX_DECLARATIONS = 4_000
_NAME = re.compile(r"(?:@[A-Za-z0-9._-]+/)?[A-Za-z0-9_-][A-Za-z0-9._-]*\Z")
_VERSION = re.compile(r"[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.-]+)?(?:\+[A-Za-z0-9.-]+)?\Z")
_SELECTOR = re.compile(r"[A-Za-z0-9 .*~^+<>=|,-]+\Z")
_FIELDS = {
    "dependencies": "required",
    "optionalDependencies": "optional",
    "devDependencies": "development",
    "peerDependencies": "peer",
}
_FLAGS = ("dev", "optional", "devOptional", "inBundle")


@dataclass(frozen=True)
class _Package:
    record: dict
    install_name: str | None
    name: str | None
    version: str | None


def _unique_object(items):
    result = {}
    for key, value in items:
        if key in result:
            _fail("npm lockfile contains duplicate JSON object keys")
        result[key] = value
    return result


def _nonfinite_constant(_):
    _fail("npm lockfile must use finite JSON numbers")


def _bounded_integer(value):
    if len(value) > 128:
        _fail("npm lockfile exceeds the integer length limit")
    return int(value)


def _finite_float(value):
    number = float(value)
    if not isfinite(number):
        _nonfinite_constant(value)
    return number


def _name(value):
    if isinstance(value, str) and len(value) <= 214 and _NAME.fullmatch(value):
        if value not in {"node_modules", "favicon.ico"}:
            return value
    return None


def _is_location(value):
    if not isinstance(value, str) or len(value) > 1024:
        return False
    if value == "":
        return True
    parts = value.split("/")
    return (
        len(parts) <= 64
        and all(part and part.isprintable() and part not in {".", ".."} for part in parts)
        and "\\" not in value
        and ":" not in value
    )


def _pointer(*parts):
    return "/" + "/".join(part.replace("~", "~0").replace("/", "~1") for part in parts)


def _id(kind, *parts):
    return f"npm-lock-{kind}:" + sha256(_pointer(*parts).encode("utf-8")).hexdigest()


def _read_lock(path):
    try:
        source = Path(path)
    except (TypeError, ValueError):
        _fail("Use a readable local npm lockfile")
    if str(source).startswith(("\\\\", "//")):
        _fail("Use a local regular npm lockfile")
    try:
        source = source.resolve(strict=True)
        remote = str(source).startswith(("\\\\", "//"))
        regular = not remote and stat.S_ISREG(source.stat().st_mode)
        if regular:
            with source.open("rb") as stream:
                payload = stream.read(_MAX_BYTES + 1)
    except (OSError, RuntimeError, ValueError):
        _fail("Use a readable local npm lockfile")
    if not regular:
        _fail("Use a local regular npm lockfile")
    if len(payload) > _MAX_BYTES:
        _fail("npm lockfile exceeds the input size limit")
    try:
        document = json.loads(
            payload.decode("utf-8-sig"),
            object_pairs_hook=_unique_object,
            parse_constant=_nonfinite_constant,
            parse_int=_bounded_integer,
            parse_float=_finite_float,
        )
    except (json.JSONDecodeError, UnicodeDecodeError, RecursionError):
        _fail("Use one valid UTF-8 npm lockfile")
    if not isinstance(document, dict):
        _fail("Use an npm lockfile JSON object")
    lock_version = document.get("lockfileVersion")
    if type(lock_version) is not int or lock_version not in (2, 3):
        _fail("Use npm lockfileVersion 2 or 3 with a packages map")
    records = document.get("packages")
    if not isinstance(records, dict) or "" not in records:
        _fail("npm lockfile must include a packages map and its root record")
    if len(records) > _MAX_RECORDS:
        _fail("npm lockfile exceeds the package record limit")
    packages = {}
    for location, record in records.items():
        if not _is_location(location) or not isinstance(record, dict):
            _fail("npm lockfile packages must be objects at canonical relative locations")
        if any(type(record[key]) is not bool for key in (*_FLAGS, "link") if key in record):
            _fail("npm lockfile package flags must be booleans")
        tail = location.split("/")
        scope_length = 2 if len(tail) >= 3 and tail[-2].startswith("@") else 1
        slot = "/".join(tail[-scope_length:])
        installed = None
        if len(tail) > scope_length and tail[-scope_length - 1] == "node_modules":
            installed = _name(slot)
        candidate = record.get("name", document.get("name") if location == "" else installed)
        version = record.get("version")
        packages[location] = _Package(
            record, installed, _name(candidate),
            version if isinstance(version, str) and len(version) <= 128 and _VERSION.fullmatch(version) else None,
        )
    return lock_version, packages, sha256(payload).hexdigest()


def _roots(package_paths, packages):
    if package_paths is None:
        return ("",)
    if not isinstance(package_paths, (list, tuple)) or not package_paths:
        _fail("package_paths must be a nonempty list or tuple of exact npm lockfile locations")
    if len(package_paths) > _MAX_NODES:
        _fail("npm lockfile view exceeds the package node limit")
    if any(not _is_location(path) or path not in packages for path in package_paths):
        _fail("package_paths must identify existing npm lockfile records by canonical relative location")
    if len(set(package_paths)) != len(package_paths):
        _fail("package_paths must contain distinct npm lockfile locations")
    return tuple(package_paths)


def _nearest_record(packages, location, name):
    parts = location.split("/") if location else []
    for length in range(len(parts), -1, -1):
        if length and parts[length - 1] == "node_modules":
            continue
        candidate = "/".join([*parts[:length], "node_modules", name])
        if candidate in packages:
            return candidate
    return None


def _selector(raw, name):
    if not isinstance(raw, str) or len(raw) > 512:
        return None, None
    expected_name = name
    selector = raw
    if selector.startswith("npm:"):
        alias = selector[4:]
        delimiter = alias.find("@", 1)
        package_name = alias if delimiter == -1 else alias[:delimiter]
        expected_name = _name(package_name)
        selector = "*" if delimiter == -1 else alias[delimiter + 1:]
    if expected_name is None or not _SELECTOR.fullmatch(selector or "*"):
        return None, None
    return expected_name, raw


def _declarations(package, location, include_optional, include_dev):
    sections = {}
    for field in _FIELDS:
        declarations = package.record.get(field, {})
        if not isinstance(declarations, dict):
            _fail("npm lockfile dependency declarations must be JSON objects")
        sections[field] = declarations
    peer_meta = package.record.get("peerDependenciesMeta", {})
    if not isinstance(peer_meta, dict):
        _fail("npm lockfile peerDependenciesMeta must be a JSON object")
    for field, kind in _FIELDS.items():
        for name, raw in sorted(sections[field].items()):
            if _name(name) is None or not isinstance(raw, str):
                _fail("npm lockfile dependency declarations require names and string selectors")
            expected_name, selector = _selector(raw, name)
            evidence = {
                "dependency": name,
                "kind": kind,
                "pointer": _pointer("packages", location, field, name),
            }
            if selector is not None:
                evidence["selector"] = selector
            if kind == "peer":
                metadata = peer_meta.get(name, {})
                if not isinstance(metadata, dict) or type(metadata.get("optional", False)) is not bool:
                    _fail("npm lockfile peer optional metadata must be boolean")
                evidence["peer_optional"] = metadata.get("optional", False)
                reason = "peer_resolution_not_inferred"
            elif kind == "required" and name in sections["optionalDependencies"]:
                reason = "shadowed_by_optional"
            elif kind == "optional" and not include_optional:
                reason = "optional_view_disabled"
            elif kind == "development" and not include_dev:
                reason = "development_view_disabled"
            else:
                reason = "external_or_unrecognized_selector" if selector is None else None
            yield name, expected_name, evidence, reason


def _reason(target, source, packages, expected):
    if target is None:
        return "package_not_recorded"
    if packages[target].record.get("link", False):
        return "linked_record_not_followed"
    if target == source:
        return "same_location"
    if packages[target].name != expected:
        return "package_name_differs_or_unrecorded"
    return None


def _collect(packages, roots, include_optional, include_dev):
    pending = deque(roots)
    seen = set(roots)
    edges = defaultdict(list)
    observations = defaultdict(list)
    count = 0
    while pending:
        location = pending.popleft()
        package = packages[location]
        if package.record.get("link", False):
            continue
        for name, expected, evidence, reason in _declarations(package, location, include_optional, include_dev):
            count += 1
            if count > _MAX_DECLARATIONS:
                _fail("npm lockfile view exceeds the declaration limit; use narrower package_paths")
            target = None
            if reason is None:
                target = _nearest_record(packages, location, name)
                reason = _reason(target, location, packages, expected)
            if target is not None:
                evidence["recorded_location"] = target
            if reason is not None:
                observations[location].append({**evidence, "reason": reason})
                continue
            edges[location, target].append(evidence)
            if len(edges) > _MAX_EDGES:
                _fail("npm lockfile view exceeds the connector limit; use narrower package_paths")
            if target not in seen:
                seen.add(target)
                if len(seen) > _MAX_NODES:
                    _fail("npm lockfile view exceeds the package node limit; use narrower package_paths")
                pending.append(target)
    return seen, edges, observations


def _node(location, package, is_root, observations):
    name = package.name or package.install_name or location.rsplit("/", 1)[-1] or "Project root"
    label = [name]
    if package.version:
        label.append(package.version)
    parent = location.rpartition("/node_modules/")[0]
    if package.install_name and parent:
        owner = parent.rsplit("/node_modules/", 1)[-1].removeprefix("node_modules/")
        label.append(f"nested in {owner}")
    role = "selected" if is_root else "dependency"
    color = "#21416A" if is_root else "#173D40"
    width = max(184, min(385, 34 + 8 * max(map(len, label))))
    line_width = (width - 30) / 8
    height = max(60, 24 + 18 * sum(ceil(len(line) / line_width) for line in label))
    return Node(
        _id("package", location),
        "\n".join(label),
        NodeParams=NodeParams(width=width, height=height),
        NodeStyleParams=NodeStyleParams(
            fill=color, fill_end="#132538", border_color="#7DAAEA" if is_root else "#64C5B7",
            color="#F3F8FE", font_size=15, shadow=False,
        ),
        metadata={
            "source": "npm-lock",
            "package_location": location,
            "install_name": package.install_name,
            "package_name": package.name,
            "locked_version": package.version,
            "role": role,
            "pointer": _pointer("packages", location),
            "flags": {flag: package.record[flag] for flag in _FLAGS if flag in package.record},
            "linked": package.record.get("link", False),
            "unresolved_dependencies": observations,
        },
    )


def _edge(source, target, evidence):
    kinds = {declaration["kind"] for declaration in evidence}
    required = "required" in kinds
    optional = "optional" in kinds
    return Edge(
        _id("declaration", source, target),
        _id("package", source),
        _id("package", target),
        label="" if required else "optional" if optional else "dev",
        EdgeParams=EdgeParams(routing="orthogonal", arrow_size=7),
        EdgeStyleParams=EdgeStyleParams(
            color="#77ABC8" if required else "#DDAC6F" if optional else "#9B92D5",
            dash="solid" if required else "dashed", font_size=11,
        ),
        metadata={
            "source": "npm-lock",
            "from_location": source,
            "to_location": target,
            "declarations": evidence,
            "evidence": "nearest_recorded_package_location",
        },
    )


def ImportNpmLock(
    path: str | Path,
    package_paths: list[str] | tuple[str, ...] | None = None,
    *,
    id: str | int = "npm-lock-dependencies",
    title: str | None = None,
    include_optional: bool = True,
    include_dev: bool = False,
):
    """Import a bounded, editable view of a local npm v2/v3 lockfile.

    Use exact packages-map locations in package_paths, or start from its root
    record. Arrows point from dependent to the nearest recorded installed slot
    matching the declared package name. Peer, linked, external, shadowed and
    absent cases are review metadata. No registry, installation, version range
    satisfaction or runtime module resolution is consulted.
    """
    if type(include_optional) is not bool or type(include_dev) is not bool:
        _fail("include_optional and include_dev must be booleans")
    lock_version, packages, digest = _read_lock(path)
    roots = _roots(package_paths, packages)
    seen, edges, observations = _collect(packages, roots, include_optional, include_dev)
    root_set = set(roots)
    selected = (*roots, *sorted(seen - root_set))
    return Diagram(
        nodes=tuple(_node(location, packages[location], location in root_set, observations[location])
                    for location in selected),
        edges=tuple(_edge(source, target, edges[source, target]) for source, target in sorted(edges)),
        id=id,
        title=title if title is not None else "npm locked dependencies",
        ThemeParams=ThemeParams(mode="ink", background="#101C2A", accent="#73C9C3"),
        LayoutParams=LayoutParams(algorithm="elk-layered", direction="LR", gap=32, rank_gap=96),
        metadata={"npm_lock_source": {
            "lockfile_version": lock_version,
            "sha256": digest,
            "recorded_packages": len(packages),
            "package_paths": list(roots),
            "include_optional": include_optional,
            "include_dev": include_dev,
            "observed_declarations": sum(map(len, edges.values())) + sum(map(len, observations.values())),
            "native_nodes": len(seen),
            "native_edges": len(edges),
            "review_observations": sum(map(len, observations.values())),
            "semantics": "nearest_recorded_package_location",
        }},
    )
