"""Import observed Go module requirements and workspace membership."""
from collections import defaultdict
from dataclasses import dataclass
from hashlib import sha256
import json
from pathlib import Path
import re
import stat

from . import Diagram, Edge, Node, _fail
from .params import EdgeParams, EdgeStyleParams, LayoutParams, NodeParams, NodeStyleParams, ThemeParams


_MAX_FILE = 1024 ** 2
_MAX_TOTAL = 8 * _MAX_FILE
_MAX_MEMBERS = 64
_MAX_NODES = 256
_MAX_EDGES = 1200
_MAX_STATEMENTS = 4000
_TOKEN = re.compile(r'//.*|"(?:\\.|[^"\\])*"|`[^`]*`|=>|[()]|[^ \t\r"`()]+')
_MODULE = re.compile(r"[A-Za-z0-9._~+-]+(?:/[A-Za-z0-9._~+-]+)*\Z")
_VERSION = re.compile(r"v[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.-]+)?(?:\+[A-Za-z0-9.-]+)?\Z")
_GO = re.compile(r"[1-9][0-9]*\.[0-9]+(?:\.[0-9]+|(?:beta|rc)[0-9]+)?\Z")
_COMMON = {"go", "toolchain", "replace", "godebug"}
_BLOCKS = {"require", "replace", "exclude", "use", "retract", "tool", "ignore", "godebug"}


@dataclass(frozen=True)
class _Declaration:
    keyword: str
    arguments: tuple[str, ...]
    line: int
    indirect: bool = False


def _error(file, line, detail):
    _fail(f"{file}:{line}: {detail}")


def _tokens(line, file, number):
    words, comment, end = [], "", 0
    for match in _TOKEN.finditer(line):
        if line[end:match.start()].strip(" \t\r"):
            _error(file, number, "Malformed Go directive token")
        word = match[0]
        end = match.end()
        if word.startswith("//"):
            comment = word[2:].strip()
            break
        if word.startswith('"'):
            try:
                word = json.loads(word)
            except ValueError:
                _error(file, number, "Unsupported escape in quoted Go directive")
        elif word.startswith("`"):
            word = word[1:-1]
        if len(word) > 1024 or (word and not word.isprintable()):
            _error(file, number, "Oversized or nonprintable Go directive token")
        words.append(word)
    if line[end:].strip(" \t\r"):
        _error(file, number, "Malformed Go directive token")
    return words, comment


def _directives(payload, file, workspace):
    try:
        lines = payload.decode("utf-8-sig").split("\n")
    except UnicodeDecodeError:
        _fail(f"{file}: use a UTF-8 Go manifest")
    allowed = _COMMON | ({"use"} if workspace else {"module", "require", "exclude", "retract", "tool", "ignore"})
    block = None
    entries = []
    for number, line in enumerate(lines, 1):
        words, comment = _tokens(line, file, number)
        if not words:
            continue
        if block:
            if words == [")"]:
                block = None
                continue
            keyword = block
        else:
            keyword, *words = words
            if keyword not in allowed:
                _error(file, number, "Unsupported Go manifest directive")
            if words == ["("] and keyword in _BLOCKS:
                block = keyword
                continue
        if not words or "(" in words or ")" in words:
            _error(file, number, "Malformed Go directive block or missing arguments")
        indirect = (
            keyword == "require"
            and (comment == "indirect" or comment.startswith(("indirect ", "indirect\t", "indirect;")))
        )
        entries.append(_Declaration(keyword, tuple(words), number, indirect))
        if len(entries) > _MAX_STATEMENTS:
            _fail(f"{file}: Go manifest exceeds the directive limit")
    if block:
        _error(file, len(lines), "Unclosed Go directive block")
    return entries


def _module(value, file, line):
    if (len(value) > 240 or not _MODULE.fullmatch(value)
            or any(part in {".", ".."} for part in value.split("/"))):
        _error(file, line, "Invalid or unsupported Go module path")
    return value


def _version(value, file, line):
    if len(value) > 128 or not _VERSION.fullmatch(value):
        _error(file, line, "Use a literal Go module version such as v1.2.3")
    return value


def _evidence(file, entry, **values):
    return {"file": file, "line": entry.line, "directive": entry.keyword, **values}


def _module_version(entry, file):
    if len(entry.arguments) != 2:
        _error(file, entry.line, "Expected a Go module path and literal version")
    path, version = entry.arguments
    return _module(path, file, entry.line), _version(version, file, entry.line)


def _replacement(entry, file):
    words = entry.arguments
    if words.count("=>") != 1 or words.index("=>") not in (1, 2):
        _error(file, entry.line, "Malformed Go replacement rule")
    arrow = words.index("=>")
    source, target = words[:arrow], words[arrow + 1:]
    line = entry.line
    path = _module(source[0], file, line)
    version = _version(source[1], file, line) if len(source) == 2 else None
    if len(target) == 2:
        replacement = {"kind": "module_version", "followed": False,
                       "module": _module(target[0], file, line), "version": _version(target[1], file, line)}
    elif len(target) == 1:
        location = target[0]
        portable = location == "." or location.startswith(("./", "../"))
        if not portable and not location.startswith(("/", "\\")) and not re.match(r"^[A-Za-z]:[/\\]", location):
            _error(file, line, "Local Go replacements require a directory path")
        replacement = {"kind": "local_directory", "followed": False}
        if portable and "\\" not in location and ":" not in location:
            replacement["relative_path"] = location
    else:
        _error(file, line, "Go replacement needs a module version or local directory")
    return _evidence(file, entry, module=path, version=version, replacement=replacement)


def _parse(payload, file, workspace=False):
    scalars, requirements, observations, uses = {}, [], [], []
    for entry in _directives(payload, file, workspace):
        kind, values, line = entry.keyword, entry.arguments, entry.line
        if kind in {"module", "go", "toolchain"}:
            if len(values) != 1 or kind in scalars:
                _error(file, line, f"Expected one {kind} declaration")
            value = values[0]
            if kind == "module":
                _module(value, file, line)
            elif kind == "go" and not _GO.fullmatch(value):
                _error(file, line, "Invalid Go language version")
            elif kind == "toolchain" and value != "default" and not re.fullmatch(r"go[0-9][A-Za-z0-9._-]*", value):
                _error(file, line, "Invalid Go toolchain name")
            scalars[kind] = _evidence(file, entry, value=value)
        elif kind in {"require", "exclude"}:
            path, version = _module_version(entry, file)
            fact = _evidence(file, entry, module=path, version=version)
            if kind == "require":
                requirements.append({**fact, "indirect": entry.indirect})
            else:
                observations.append(fact)
        elif kind == "replace":
            observations.append(_replacement(entry, file))
        elif kind == "use":
            if len(values) != 1:
                _error(file, line, "Expected one Go workspace member directory")
            uses.append((_member(values[0], file, line), _evidence(file, entry)))
        else:
            observations.append(_evidence(file, entry, reason="outside_module_relationship_view"))
    if workspace and "go" not in scalars:
        _fail(f"{file}: go.work requires a go directive")
    if not workspace and "module" not in scalars:
        _fail(f"{file}: go.mod requires a module directive")
    return scalars, requirements, observations, uses


def _member(value, file, line):
    if value in {".", "./"}:
        return "."
    relative = value.removeprefix("./")
    if (len(relative) > 512 or len(relative.split("/")) > 32 or
            any(not part or part in {".", ".."} or part.endswith((" ", ".")) or not part.isprintable()
                for part in relative.split("/")) or any(mark in relative for mark in ("\\", ":", "~"))):
        _error(file, line, "Use a contained relative Go workspace member directory")
    return relative


def _contained_member(root, member):
    candidate = root
    parts = member.split("/") if member != "." else []
    for part in (*parts, "go.mod"):
        candidate /= part
        try:
            details = candidate.lstat()
        except OSError:
            _fail(f"Go workspace member {member!r} has no readable go.mod")
        if _linked(details):
            _fail(f"Go workspace member {member!r} traverses a linked path")
    return candidate


def _linked(details):
    reparse_flag = getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0)
    return stat.S_ISLNK(details.st_mode) or bool(getattr(details, "st_file_attributes", 0) & reparse_flag)


def _read(path, file, budget):
    try:
        if not stat.S_ISREG(path.stat().st_mode):
            _fail(f"{file}: use a regular Go manifest")
        with path.open("rb") as stream:
            payload = stream.read(_MAX_FILE + 1)
    except OSError:
        _fail(f"{file}: use a readable Go manifest")
    if len(payload) > _MAX_FILE or len(payload) > budget:
        _fail(f"{file}: Go manifest input exceeds its size limit")
    return payload


def _workset(path, root_payload, members):
    scalars, _, observations, uses = _parse(root_payload, "go.work", workspace=True)
    declared = dict(uses)
    if not declared or len(declared) != len(uses):
        _fail("go.work needs distinct use declarations")
    if len(declared) > _MAX_MEMBERS:
        _fail("Go workspace exceeds the member limit")
    if members is None:
        selected = list(declared)
    else:
        if not isinstance(members, (list, tuple)) or not members or len(members) > _MAX_MEMBERS:
            _fail("members must be a nonempty sequence of declared Go workspace locations")
        selected = [_member(member, "member selection", 1) for member in members if isinstance(member, str)]
        if (len(selected) != len(members) or len(set(selected)) != len(selected)
                or any(member not in declared for member in selected)):
            _fail("members must be distinct locations declared in go.work")
    files = []
    budget = _MAX_TOTAL - len(root_payload)
    for member in selected:
        file = "go.mod" if member == "." else f"{member}/go.mod"
        payload = _read(_contained_member(path.parent, member), file, budget)
        budget -= len(payload)
        files.append((file, payload, {**declared[member], "member": member}))
    selected_set = set(selected)
    return files, {"directives": scalars, "observations": observations,
                   "declared_members": list(declared), "selected_members": selected,
                   "uninspected_members": [{**fact, "member": member} for member, fact in uses
                                           if member not in selected_set]}


def _identity(kind, *parts):
    digest = sha256(json.dumps(parts, ensure_ascii=True, separators=(",", ":")).encode("ascii")).hexdigest()
    return f"go-source-{kind}:{digest}"


def _card(path, metadata, color):
    width = max(196, min(412, 38 + 8 * len(path)))
    height = 62 + 22 * (len(path) // 48)
    return Node(_identity("module", path), path,
                NodeParams=NodeParams(width=width, height=height),
                NodeStyleParams=NodeStyleParams(
                    fill=color, fill_end="#122734", color="#F1F8FA", font_size=15,
                    border_color="#70CFC1", shadow=False,
                ), metadata=metadata)


def _requirements(origin, target, evidence, local):
    versions = list(dict.fromkeys(fact["version"] for fact in evidence))
    indirect = all(fact["indirect"] for fact in evidence)
    return Edge(
        _identity("require", origin, target), _identity("module", origin), _identity("module", target),
        label=versions[0] if len(versions) == 1 else f"{len(versions)} declared versions",
        EdgeParams=EdgeParams(routing="orthogonal", arrow_size=7),
        EdgeStyleParams=EdgeStyleParams(
            color="#ABB3D9" if indirect else "#78BCCB", dash="dashed" if indirect else "solid", font_size=11,
        ), metadata={"relationship": "require", "target_in_selected_sources": local, "declarations": evidence},
    )


def ImportGoModule(
    path: str | Path,
    *,
    members: list[str] | tuple[str, ...] | None = None,
    include_indirect: bool = True,
    id: str | int = "go-module-dependencies",
    title: str | None = None,
):
    """Read literal relationships from go.mod or go.work and declared member manifests.

    members optionally selects exact use directories in go.work. Paths remain
    contained and local. A version label is a source requirement, and no build
    list, replacement resolution, dependency download, or Go command runs.
    """
    if type(include_indirect) is not bool:
        _fail("include_indirect must be boolean")
    try:
        source = Path(path)
    except (TypeError, ValueError):
        _fail("Supply a local go.mod or go.work path")
    if source.name not in {"go.mod", "go.work"} or str(source).startswith(("\\\\", "//")):
        _fail("Supply a local go.mod or go.work path")
    try:
        linked = _linked(source.lstat())
    except (OSError, ValueError):
        _fail("Supply a readable local Go manifest")
    if linked:
        _fail("Supply a Go manifest file directly, without a link")
    try:
        source = source.resolve(strict=True)
    except (OSError, ValueError, RuntimeError):
        _fail("Supply a readable local Go manifest")
    if str(source).startswith(("\\\\", "//")):
        _fail("Supply a local go.mod or go.work path")
    file = "go.work" if source.name == "go.work" else "go.mod"
    payload = _read(source, file, _MAX_TOTAL)
    workspace = None
    if file == "go.work":
        files, workspace = _workset(source, payload, members)
    else:
        if members is not None:
            _fail("members is available only for go.work")
        files = [(file, payload, None)]
    sources = {file: sha256(payload).hexdigest()}
    local, relations, required_modules = {}, defaultdict(list), set()
    statement_count = 0
    for name, data, membership in files:
        sources[name] = sha256(data).hexdigest()
        directives, requirements, observations, _ = _parse(data, name)
        statement_count += len(requirements) + len(observations)
        if statement_count > _MAX_STATEMENTS:
            _fail("Go declaration view exceeds its evidence limit; select narrower workspace members")
        module = directives["module"]["value"]
        if module in local:
            _fail("Selected Go workspace files declare the same module path")
        local[module] = {
            "module": module, "role": "workspace_member" if workspace else "source_module",
            "directives": directives, "observations": observations, "membership": membership,
        }
        for fact in requirements:
            target = fact["module"]
            if target == module or (fact["indirect"] and not include_indirect):
                reason = "same_module" if target == module else "indirect_view_disabled"
                observations.append({**fact, "reason": reason})
                continue
            relations[module, target].append(fact)
            required_modules.add(target)
    if (len(set(local) | required_modules) + bool(workspace) > _MAX_NODES
            or len(relations) + (len(local) if workspace else 0) > _MAX_EDGES):
        _fail("Go declaration view exceeds its node or connector limit; select narrower workspace members")
    nodes = [_card(module, record, "#21466A") for module, record in local.items()]
    nodes.extend(_card(name, {"module": name, "role": "declared_requirement"}, "#183E42")
                 for name in sorted(required_modules - set(local)))
    edges = [_requirements(origin, target, evidence, target in local)
             for (origin, target), evidence in sorted(relations.items())]
    if workspace:
        workspace_id = _identity("workspace")
        label = f"Go workspace\n{len(local)} of {len(workspace['declared_members'])} members"
        nodes.insert(0, Node(workspace_id, label, NodeParams=NodeParams(width=215, height=76),
                             NodeStyleParams=NodeStyleParams(fill="#4A3766", color="#FEF8FF", border_color="#CABAF2"),
                             metadata={"role": "go_workspace", **workspace}))
        edges[:0] = [
            Edge(_identity("use", module), workspace_id, _identity("module", module), label="use",
                 EdgeParams=EdgeParams(routing="orthogonal", arrow_size=7),
                 EdgeStyleParams=EdgeStyleParams(color="#C4AAD8", dash="dotted", font_size=12),
                 metadata={"relationship": "use", "declarations": [record["membership"]]})
            for module, record in local.items()
        ]
    return Diagram(
        nodes, edges, id=id, title=title if title is not None else "Go module declarations",
        ThemeParams=ThemeParams(mode="ink", background="#101E2A", accent="#7ECABB"),
        LayoutParams=LayoutParams(algorithm="elk-layered", direction="LR", gap=36, rank_gap=120),
        metadata={"go_source": {"input": file, "source_sha256": sources,
                                "include_indirect": include_indirect,
                                "semantics": "observed_manifest_declarations"}},
    )
