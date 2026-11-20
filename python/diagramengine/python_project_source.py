"""Create a native evidence view of explicit Python project declarations."""

from collections import defaultdict
from dataclasses import dataclass, field
from graphlib import CycleError, TopologicalSorter
from hashlib import sha256
import json
from pathlib import Path
import re
from typing import Literal

from . import Diagram, Edge, Node, _fail
from .params import EdgeParams, EdgeStyleParams, LayoutParams, NodeParams, NodeStyleParams, ThemeParams


PythonProjectView = Literal["all", "requirements", "installation", "development", "entry_points"]
_SECTIONS = {
    "all": {"installation", "development", "entry_points"},
    "requirements": {"installation", "development"},
    "installation": {"installation"},
    "development": {"development"},
    "entry_points": {"entry_points"},
}
_MAX_BYTES = 1_000_000
_MAX_DECLARATIONS = 1000
_MAX_OBSERVATIONS = 320
_NAME = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9_.-]*[A-Za-z0-9])?\Z")
_PLUGIN_GROUP = re.compile(r"\w+(?:\.\w+)*\Z")
_SCOPES = {
    "project": ("#23496C", "#132B42", "#83C5FF"),
    "runtime": ("#1A4549", "#132F36", "#77D6CB"),
    "extra": ("#294763", "#152F43", "#86C8FF"),
    "group": ("#473A64", "#2B2340", "#C5ABF8"),
    "build": ("#574126", "#31261A", "#F4C784"),
    "entry_point": ("#3B446A", "#252C47", "#A7B9FA"),
    "target": ("#2C4161", "#172B45", "#9DC9F8"),
    "distribution": ("#26394A", "#192A3A", "#91B6D0"),
}


def _problem(path, reason):
    _fail(f"pyproject.toml {json.dumps(path, ensure_ascii=True)}: {reason}")


def _table(value, path):
    if type(value) is not dict or len(value) > _MAX_OBSERVATIONS:
        _problem(path, "use a bounded TOML table")
    return value


def _array(value, path):
    if type(value) is not list or len(value) > _MAX_OBSERVATIONS:
        _problem(path, "use a bounded TOML array")
    return value


def _text(value, path, maximum=1024):
    if (type(value) is not str or not value or len(value) > maximum
            or not value.strip() or any(ord(char) < 32 or ord(char) == 127 for char in value)):
        _problem(path, "use a bounded single-line string")
    return value


def _norm(name, path):
    name = _text(name, path, 128)
    if not _NAME.fullmatch(name):
        _problem(path, "invalid Python distribution, extra, or dependency-group name")
    return re.sub(r"[-_.]+", "-", name).lower()


def _load(path):
    try:
        try:
            import tomllib as toml
        except ImportError:
            import tomli as toml
        from packaging.requirements import InvalidRequirement, Requirement
    except ImportError:
        _fail("Install diagramengine[python-project] to inspect a Python project manifest")
    try:
        source = Path(path).absolute()
        if (source.name != "pyproject.toml" or str(source).startswith(("\\\\", "//"))
                or source.resolve(strict=True) != source or not source.is_file()):
            _fail("Supply a local pyproject.toml file directly, without links")
        with source.open("rb") as file:
            payload = file.read(_MAX_BYTES + 1)
    except (OSError, TypeError, RuntimeError):
        _fail("Supply a readable local pyproject.toml file")
    if len(payload) > _MAX_BYTES:
        _fail("pyproject.toml exceeds one million bytes")
    try:
        value = toml.loads(payload.decode("utf-8"))
    except (ValueError, RecursionError):
        _fail("Use valid, bounded UTF-8 TOML with unique declarations")
    return value, sha256(payload).hexdigest(), Requirement, InvalidRequirement


def _identity(role, *args):
    encoded = json.dumps(args, ensure_ascii=True, separators=(",", ":")).encode("ascii")
    return "pyproject-" + role + ":" + sha256(encoded).hexdigest()


@dataclass
class _Evidence:
    project: str
    nodes: dict = field(default_factory=dict)
    links: dict = field(default_factory=lambda: defaultdict(list))
    observations: list = field(default_factory=list)
    count: int = 0

    def node(self, kind, keys, label, **metadata):
        identity = _identity(kind, self.project, *keys)
        self.nodes.setdefault(identity, (kind, label, metadata))
        return identity

    def _check_limit(self, path):
        self.count += 1
        if self.count > _MAX_DECLARATIONS:
            _problem(path, "too many declarations; use a smaller manifest")

    def record(self, origin, target, relation, section, path, **facts):
        self._check_limit(path)
        self.links[origin, target, relation, section].append({"pointer": path, **facts})

    def observe(self, path, section, reason, **facts):
        self._check_limit(path)
        self.observations.append({"pointer": path, "section": section, "reason": reason, **facts})

    def diagram(self, identity, title, project, digest, view, dynamic):
        visible = {project}
        links = []
        for (source, target, relation, section), declarations in self.links.items():
            if section not in _SECTIONS[view]:
                continue
            visible.update((source, target))
            ink = _SCOPES[self.nodes[source][0]][-1]
            links.append(Edge(
                _identity("relation", source, target, relation), source, target,
                EdgeParams=EdgeParams(routing="orthogonal"),
                EdgeStyleParams=EdgeStyleParams(color=ink, dash="dashed" if relation == "includes_group" else "solid"),
                metadata={"relationship": relation, "declarations": declarations},
            ))
        nodes = []
        for identity_key, (kind, label, data) in self.nodes.items():
            if identity_key not in visible:
                continue
            fill, end, border = _SCOPES[kind]
            width = min(470, max(172, 32 + 8 * max(map(len, label.splitlines()))))
            height = 66 + 22 * (len(label) > 52 or "\n" in label)
            nodes.append(Node(
                identity_key, label, NodeParams=NodeParams(width=width, height=height),
                NodeStyleParams=NodeStyleParams(
                    fill=fill, fill_end=end, border_color=border, color="#F2F8FF",
                    font_size=17 if kind == "project" else 15, font_weight=650, shadow=False,
                ),
                metadata={"role": kind, **data},
            ))
        return Diagram(nodes, links, id=identity, title=title,
                       ThemeParams=ThemeParams(background="#101E2B", foreground="#F0F7FC", accent="#82CED6"),
                       LayoutParams=LayoutParams(algorithm="dagre", direction="LR", rank_gap=122, gap=38),
                       metadata={"source": {"format": "python-project-toml", "file": "pyproject.toml",
                                            "sha256": digest, "view": view, "dynamic": dynamic,
                                            "observations": [item for item in self.observations
                                                             if item["section"] in _SECTIONS[view]]}})


def _requirements(value, path, origin, relation, section, evidence, requirement_type, invalid_requirement,
                  include=None):
    for index, item in enumerate(_array(value, path)):
        pointer = [*path, index]
        if type(item) is dict and include is not None:
            if set(item) != {"include-group"}:
                _problem(pointer, "use only the explicit include-group record")
            include(origin, item["include-group"], pointer)
            continue
        literal = _text(item, pointer)
        try:
            parsed = requirement_type(literal)
        except (invalid_requirement, RecursionError):
            _problem(pointer, "require a valid Python dependency specifier")
        name = _norm(parsed.name, pointer)
        if parsed.url is not None:
            evidence.observe(pointer, section, "direct_reference_not_copied", distribution=name)
            continue
        target = evidence.node("distribution", (name,), name, distribution=name)
        evidence.record(origin, target, relation, section, pointer, literal=literal,
                        marker=str(parsed.marker) if parsed.marker is not None else None,
                        extras=sorted(parsed.extras), specifier=str(parsed.specifier))


def _groups(root, project, evidence, parse_requirements):
    source = ["dependency-groups"]
    groups = _table(root.get(source[0], {}), source)
    names, group_ids = {}, {}
    for name in groups:
        path = [*source, name]
        key = _norm(name, path)
        if key in names:
            _problem(path, "names collide after normalizing dependency groups")
        names[key] = name
        group_ids[key] = evidence.node("group", (key,), name + "\nDependency group", name=name, pointer=path)
        evidence.record(project, group_ids[key], "declares_local_group", "development", path)
    precedents = defaultdict(list)

    def include(origin, name, pointer):
        key = _norm(name, [*pointer, "include-group"])
        if key not in group_ids:
            _problem(pointer, "include-group target is absent")
        target = group_ids[key]
        precedents[origin].append(target)
        evidence.record(origin, target, "includes_group", "development", [*pointer, "include-group"], literal=name)

    for key, name in names.items():
        parse_requirements(groups[name], [*source, name], group_ids[key], "local_group_requirement", "development",
                           include=include)
    try:
        TopologicalSorter(precedents).prepare()
    except CycleError:
        _problem(source, "include-group links contain a cycle")


def _target(value, path, callable_required):
    literal = _text(value, path)
    module, colon, obj = literal.partition(":")
    if (not all(part.isidentifier() for part in module.strip().split("."))
            or (colon and not all(part.isidentifier() for part in obj.strip().split(".")))
            or (callable_required and not colon)):
        _problem(path, "use module:object for a command or module[:object] for other entry points")
    return literal, module.strip() + (':' + obj.strip() if colon else '')


def _entry_points(project, root, evidence):
    def group(names, namespace, path, kind):
        for name, value in _table(names, path).items():
            pointer = [*path, name]
            if _text(name, pointer, 128).strip() != name or any(char in name for char in "[]="):
                _problem(pointer, "invalid entry-point name")
            literal, reference = _target(value, pointer, callable_required=namespace in {"console_scripts", "gui_scripts"})
            command = evidence.node("entry_point", (namespace, name), name + "\n" + kind,
                                    name=name, entry_point_group=namespace, pointer=pointer)
            target = evidence.node("target", (reference,), reference, target=reference)
            evidence.record(root, command, "declares_entry_point", "entry_points", pointer)
            evidence.record(command, target, "declares_object_reference", "entry_points", pointer, literal=literal)

    group(project.get("scripts", {}), "console_scripts", ["project", "scripts"], "Console script")
    group(project.get("gui-scripts", {}), "gui_scripts", ["project", "gui-scripts"], "GUI script")
    path = ["project", "entry-points"]
    for name, value in _table(project.get("entry-points", {}), path).items():
        pointer = [*path, name]
        if (name in {"console_scripts", "gui_scripts"}
                or not _PLUGIN_GROUP.fullmatch(_text(name, pointer, 128))):
            _problem(pointer, "use valid plugin group names and the dedicated script tables")
        group(value, name, pointer, name)


def ImportPythonProject(
    path: str | Path,
    *,
    view: PythonProjectView = "all",
    id: str | int | None = None,
    title: str | None = None,
) -> dict:
    """Map explicit requirements, dependency groups and entry points from pyproject.toml.

    Choose a full manifest, all requirements, installation requirements, local
    development groups, or entry points. The source is declarative; markers,
    direct URLs, build backends and entry point targets are never executed.
    """
    if type(view) is not str or view not in _SECTIONS:
        _fail("Choose a Python project view: all, requirements, installation, development, or entry_points")
    value, digest, requirement_type, invalid_requirement = _load(path)
    project = _table(value.get("project", {}), ["project"])
    name = _text(project.get("name"), ["project", "name"], 128)
    key = _norm(name, ["project", "name"])
    dynamic = [_text(item, ["project", "dynamic", i], 128)
               for i, item in enumerate(_array(project.get("dynamic", []), ["project", "dynamic"]))]
    if len(dynamic) != len(set(dynamic)) or set(dynamic).intersection(project):
        _problem(["project", "dynamic"], "use distinct fields absent from the static project table")

    evidence = _Evidence(key)
    identity = evidence.node("project", (), name, name=name, normalized_name=key, pointer=["project", "name"],
                             **{field: _text(project[field], ["project", field]) for field in ("version", "requires-python")
                                if field in project})

    def parse_requirements(entries, pointer, origin, relation, section, include=None):
        _requirements(entries, pointer, origin, relation, section, evidence, requirement_type, invalid_requirement, include)

    path = ["project", "dependencies"]
    if "dependencies" in project:
        runtime = evidence.node("runtime", (), "Runtime requirements", pointer=path)
        evidence.record(identity, runtime, "declares_runtime_requirements", "installation", path)
        parse_requirements(project["dependencies"], path, runtime, "runtime_requirement", "installation")

    path = ["project", "optional-dependencies"]
    seen = set()
    for extra, entries in _table(project.get("optional-dependencies", {}), path).items():
        pointer = [*path, extra]
        key = _norm(extra, pointer)
        if key in seen:
            _problem(pointer, "names collide after normalizing optional extras")
        seen.add(key)
        identifier = evidence.node("extra", (key,), extra + "\nInstallable extra", name=extra, pointer=pointer)
        evidence.record(identity, identifier, "declares_extra", "installation", pointer)
        parse_requirements(entries, pointer, identifier, "extra_requirement", "installation")
    _groups(value, identity, evidence, parse_requirements)

    if "build-system" in value:
        path = ["build-system"]
        build = _table(value["build-system"], path)
        build_id = evidence.node("build", (), "Build environment", pointer=path)
        evidence.record(identity, build_id, "declares_build_environment", "installation", path)
        parse_requirements(build.get("requires"), [*path, "requires"], build_id, "build_requirement", "installation")
        if "build-backend" in build:
            pointer = [*path, "build-backend"]
            literal, backend = _target(build["build-backend"], pointer, callable_required=False)
            target = evidence.node("target", (backend,), backend, target=backend)
            evidence.record(build_id, target, "declares_build_backend", "installation", pointer, literal=literal)
        if "backend-path" in build:
            pointer = [*path, "backend-path"]
            paths = [_text(item, [*pointer, i]) for i, item in enumerate(_array(build["backend-path"], pointer))]
            evidence.observe(pointer, "installation", "backend_paths_uninspected", count=len(paths))

    _entry_points(project, identity, evidence)
    default_title = {"all": "project declarations", "requirements": "requirements",
                     "installation": "installation", "development": "development groups",
                     "entry_points": "entry points"}
    return evidence.diagram(id if id is not None else _identity("view", evidence.project, view),
                            title if title is not None else f"{name} {default_title[view]}",
                            identity, digest, view, dynamic)
