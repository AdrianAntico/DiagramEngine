"""Map literal Docker Compose service declarations into native diagrams."""

from collections import defaultdict
from dataclasses import dataclass
from hashlib import sha256
import json
from pathlib import Path
import re

from . import Diagram, Edge, Node, _fail
from .params import EdgeParams, EdgeStyleParams, LayoutParams, NodeParams, NodeStyleParams, ThemeParams


_MAX_BYTES = 4 * 1024 * 1024
_MAX_NODES = 60_000
_MAX_DEPTH = 48
_MAX_MAP = 4096
_MAX_SERVICES = 128
_MAX_PROFILES = 64
_MAX_DECLARATIONS = 1800
_NAME = re.compile(r"[A-Za-z0-9_.-]{1,128}\Z")
_CONDITIONS = {
    "service_started": "",
    "service_healthy": "healthy",
    "service_completed_successfully": "completed",
}
_NAMESPACES = ("network_mode", "ipc", "pid")
_TAG = "tag:yaml.org,2002:"


@dataclass(frozen=True)
class _Entry:
    value: object
    line: int | None = None


def _json_object(items, subject="Compose"):
    result = {}
    for name, value in items:
        if name in result:
            _fail(f"{subject} JSON contains duplicate mapping keys")
        result[name] = value
    return result


def _invalid_json_constant(_, subject="Compose"):
    _fail(f"{subject} JSON must use standard finite numbers")


def _yaml_root(text, subject="Compose", stream=False, *, extra=None):
    try:
        import yaml
    except ImportError:
        if extra is not None:
            _fail(f"Install diagramengine[{extra}] to read {subject} YAML")
        if subject == "Compose":
            _fail("Install diagramengine[compose] to read Compose YAML, or supply a Compose JSON file")
        _fail(f"Install diagramengine[{subject.lower()}] to read {subject} YAML, or supply a {subject} JSON file")

    class BoundedLoader(yaml.BaseLoader):
        depth = 0
        events = 0

        def compose_node(self, parent, index):
            self.depth += 1
            self.events += 1
            if self.depth > _MAX_DEPTH or self.events > _MAX_NODES:
                _fail(f"{subject} YAML exceeds the nesting or syntax size limit")
            try:
                return super().compose_node(parent, index)
            finally:
                self.depth -= 1

    BoundedLoader.add_implicit_resolver(_TAG + "merge", re.compile(r"^<<$"), ["<"])
    BoundedLoader.add_implicit_resolver(_TAG + "bool",
        re.compile(r"^(?:true|True|TRUE|false|False|FALSE)$"), list("tTfF"))
    if stream:
        BoundedLoader.add_implicit_resolver(_TAG + "int",
            re.compile(r"^(?:0|[1-9][0-9]{0,8})$"), list("0123456789"))
        BoundedLoader.add_implicit_resolver(_TAG + "null",
            re.compile(r"^(?:~|null|Null|NULL)?$"), ["~", "n", "N", ""])
    try:
        if stream:
            documents = []
            for document in yaml.compose_all(text, Loader=BoundedLoader):
                if len(documents) >= 512:
                    _fail(f"{subject} YAML exceeds 512 documents")
                documents.append(document)
            return documents, yaml.nodes
        return yaml.compose(text, Loader=BoundedLoader), yaml.nodes
    except (yaml.YAMLError, RecursionError):
        if not stream:
            _fail(f"Use one valid UTF-8 {subject} YAML document with resolved local aliases")
        _fail(f"Use valid UTF-8 {subject} YAML with resolved local aliases")


class _Input:
    """Read only selected syntax nodes. YAML aliases never construct objects."""

    def __init__(self, text, json_input, *, subject="Compose", stream=False, extra=None,
                 allow_merge=True):
        self._subject = subject
        self._stream = stream
        self._maps = {}
        self._active = set()
        self._entry_count = 0
        self._allow_merge = allow_merge
        if json_input:
            try:
                parsed = json.loads(text, object_pairs_hook=lambda entries: _json_object(entries, subject),
                                    parse_constant=lambda value: _invalid_json_constant(value, subject))
                self.root = [parsed] if stream else parsed
            except (json.JSONDecodeError, RecursionError, OverflowError):
                _fail(f"Use a valid UTF-8 {subject} JSON document")
            self._yaml = None
        else:
            self.root, self._yaml = _yaml_root(text, subject, stream, extra=extra)

    def is_null(self, value):
        return value is None or (self._yaml is not None and
            isinstance(value, self._yaml.ScalarNode) and value.tag == _TAG + "null")

    def scalar(self, value):
        if self._yaml is None:
            return value
        if isinstance(value, self._yaml.ScalarNode):
            if value.tag == _TAG + "str":
                return value.value
            if value.tag == _TAG + "bool" and value.value.lower() in ("true", "false"):
                return value.value.lower() == "true"
            if self._stream and value.tag == _TAG + "int" and re.fullmatch(r"(?:0|[1-9][0-9]{0,8})", value.value):
                return int(value.value)
        return None

    def sequence(self, value):
        if self._yaml is None:
            if isinstance(value, list):
                if len(value) > _MAX_MAP:
                    _fail(f"{self._subject} sequence exceeds the entry limit")
                return [_Entry(item) for item in value]
        elif isinstance(value, self._yaml.SequenceNode) and value.tag == _TAG + "seq":
            if len(value.value) > _MAX_MAP:
                _fail(f"{self._subject} sequence exceeds the entry limit")
            return [_Entry(item, item.start_mark.line + 1) for item in value.value]
        return None

    def mapping(self, value):
        if self._yaml is None:
            if not isinstance(value, dict):
                return None
            if len(value) > _MAX_MAP:
                _fail(f"{self._subject} mapping exceeds the entry limit")
            return {key: _Entry(item) for key, item in value.items()}
        if not isinstance(value, self._yaml.MappingNode) or value.tag != _TAG + "map":
            return None
        if value in self._maps:
            return self._maps[value]
        if value in self._active or len(self._active) >= _MAX_DEPTH:
            _fail(f"{self._subject} YAML contains a recursive or excessively deep mapping merge")
        self._active.add(value)
        try:
            own = {}
            inherited = None
            for key, item in value.value:
                if key.tag == _TAG + "merge":
                    if not self._allow_merge:
                        _fail(f"{self._subject} does not support YAML merge keys")
                    if inherited is not None:
                        _fail(f"{self._subject} YAML contains duplicate mapping keys")
                    inherited = item
                    continue
                name = self.scalar(key)
                if not isinstance(name, str):
                    _fail(f"{self._subject} mappings must use literal text keys")
                if name in own:
                    _fail(f"{self._subject} YAML contains duplicate mapping keys")
                own[name] = _Entry(item, key.start_mark.line + 1)
            fields = {}
            if inherited is not None:
                members = self.sequence(inherited)
                if members is None:
                    members = [_Entry(inherited)]
                # In YAML's merge sequence, the earlier mapping wins.
                for member in reversed(members):
                    merged = self.mapping(member.value)
                    if merged is None:
                        _fail(f"{self._subject} YAML merge values must be mappings")
                    fields.update(merged)
                    if len(fields) > _MAX_MAP:
                        _fail(f"{self._subject} mapping exceeds the entry limit")
            fields.update(own)
            self._entry_count += len(fields)
            if len(fields) > _MAX_MAP or self._entry_count > _MAX_NODES:
                _fail(f"{self._subject} YAML exceeds the mapping expansion limit")
            self._maps[value] = fields
            return fields
        finally:
            self._active.remove(value)


def _valid_name(value):
    return isinstance(value, str) and _NAME.fullmatch(value) is not None


def _pointer(parts):
    return "/" + "/".join(str(part).replace("~", "~0").replace("/", "~1") for part in parts)


def _identity(kind, *parts):
    return f"compose-{kind}:" + sha256(_pointer(parts).encode("utf-8")).hexdigest()


def _evidence(path, entry, kind, **fields):
    value = {"pointer": _pointer(path), "kind": kind, **fields}
    if entry.line is not None:
        value["source_line"] = entry.line
    return value


def _target(value, evidence):
    if _valid_name(value):
        return {**evidence, "target": value}
    reason = "unresolved_interpolation" if isinstance(value, str) and "$" in value else "invalid_target"
    return {**evidence, "reason": reason}


def _depends_on(syntax, value, path):
    if (members := syntax.sequence(value.value)) is not None:
        for index, member in enumerate(members):
            yield _target(syntax.scalar(member.value), _evidence((*path, index), member, "depends_on",
                syntax="list", condition="service_started", required=True, restart=False))
        return
    fields = syntax.mapping(value.value)
    if fields is None:
        yield _evidence(path, value, "depends_on", reason="invalid_dependency_declaration")
        return
    for name, member in fields.items():
        entry = _target(name, _evidence((*path, name) if _valid_name(name) else path, member,
                                        "depends_on", syntax="mapping"))
        if entry.get("reason"):
            yield entry
            continue
        options = syntax.mapping(member.value)
        if options is None or options.keys() - {"condition", "required", "restart"}:
            yield {**entry, "reason": "unsupported_dependency_options"}
            continue
        declared = {key: syntax.scalar(item.value) for key, item in options.items()}
        resolved = {"condition": "service_started", "required": True, "restart": False, **declared}
        condition = resolved["condition"]
        if (not isinstance(condition, str) or condition not in _CONDITIONS or
                type(resolved["required"]) is not bool or type(resolved["restart"]) is not bool):
            yield {**entry, "reason": "invalid_or_unresolved_dependency_options"}
        else:
            yield {**entry, **resolved, "declared_options": sorted(declared)}


def _list_links(syntax, member, path, field):
    entries = syntax.sequence(member.value)
    if entries is None:
        yield _evidence(path, member, field, reason="invalid_relationship_list")
        return
    for index, entry in enumerate(entries):
        detail = _evidence((*path, index), entry, field)
        literal = syntax.scalar(entry.value)
        if not isinstance(literal, str) or "$" in literal:
            yield _target(literal, detail)
            continue
        name, separator, option = literal.partition(":")
        if field == "volumes_from" and name == "container" and separator:
            yield {**detail, "reason": "external_container"}
        elif separator and (not (_valid_name(option) if field == "links" else option in ("ro", "rw"))):
            yield {**detail, "reason": "invalid_relationship_option"}
        else:
            if separator:
                detail["alias" if field == "links" else "access"] = option
            yield _target(name, detail)


def _relationships(syntax, fields, path):
    if "depends_on" in fields:
        yield from _depends_on(syntax, fields["depends_on"], (*path, "depends_on"))
    for key in ("links", "volumes_from"):
        if key in fields:
            yield from _list_links(syntax, fields[key], (*path, key), key)
    for key in _NAMESPACES:
        if key not in fields:
            continue
        member = fields[key]
        literal = syntax.scalar(member.value)
        detail = _evidence((*path, key), member, key)
        if isinstance(literal, str) and literal.startswith("service:"):
            yield _target(literal.removeprefix("service:"), detail)
        elif isinstance(literal, str) and literal.startswith("container:"):
            yield {**detail, "reason": "external_container"}
        elif not isinstance(literal, str) or "$" in literal:
            yield {**detail, "reason": "invalid_or_unresolved_namespace"}
    for key, reason in (("extends", "unresolved_inheritance"), ("external_links", "external_services")):
        if key in fields:
            yield _evidence((*path, key), fields[key], key, reason=reason)


def _service_profiles(syntax, fields, path):
    entry = fields.get("profiles")
    if entry is None:
        return [], []
    profiles = syntax.sequence(entry.value)
    if profiles is not None and len(profiles) <= _MAX_PROFILES:
        names = [syntax.scalar(value.value) for value in profiles]
        if all(_valid_name(name) for name in names):
            return names, []
    return [], [_evidence((*path, "profiles"), entry, "profiles", reason="invalid_or_unresolved_profiles")]


def _service_nodes(names, sources, links):
    incoming = {target for _, target in links}
    outgoing = {start for start, _ in links}
    styles = {
        "entry": NodeStyleParams(fill="#16324A", fill_end="#245675", color="#FFFFFF", border_color="#47718F", font_size=15, shadow=False),
        "internal": NodeStyleParams(fill="#F3FAFD", fill_end="#D9ECF5", color="#173C50", border_color="#44839C", font_size=15, shadow=False),
        "dependency": NodeStyleParams(fill="#F2FBF7", fill_end="#DCEFE5", color="#173E37", border_color="#4E8E7D", font_size=15, shadow=False),
        "isolated": NodeStyleParams(fill="#EFF1F5", color="#33445D", border_color="#7889A2", font_size=15, shadow=False),
    }
    nodes = []
    for name in names:
        if name in outgoing:
            role = "internal" if name in incoming else "entry"
        else:
            role = "dependency" if name in incoming else "isolated"
        nodes.append(Node(_identity("service", name), name,
                          NodeParams=NodeParams(width=min(500, max(164, 8 * len(name) + 38)), height=62),
                          NodeStyleParams=styles[role], metadata=sources[name]))
    return nodes


def _service_edges(links):
    edges = []
    for (source, target), declarations in links.items():
        optional = all(not item.get("required", True) for item in declarations)
        captions = {_CONDITIONS[item["condition"]] for item in declarations if "condition" in item}
        caption = next(iter(captions)) if len(captions) == 1 else ""
        color = {"healthy": "#32717D", "completed": "#665179"}.get(caption, "#426D84")
        edges.append(Edge(
            _identity("relationship", source, target), _identity("service", source), _identity("service", target),
            caption, EdgeParams=EdgeParams(direction="directed", routing="orthogonal"),
            EdgeStyleParams=EdgeStyleParams(color=color, width=1.7, font_size=13, dash="dashed" if optional else "solid"),
            metadata={"kind": "compose-declared-service-relationship", "declarations": declarations},
        ))
    return edges


def ImportCompose(
    path: str | Path,
    services: list[str] | tuple[str, ...] | None = None,
    *,
    id: str | int = "compose-services",
    title: str | None = None,
) -> dict:
    """Read local Compose JSON or YAML into a declared service relationship view.

    Choose an explicit service subset or display all declared services. Edges
    follow literal Compose references and hold source pointers and YAML line
    numbers. Cross-file inheritance and indeterminate references stay visible
    as review metadata. YAML support uses the optional compose extra.
    """
    source = Path(path)
    if source.drive.startswith("\\\\") or not source.is_file():
        _fail("Supply a regular local Compose document")
    with source.open("rb") as file:
        data = file.read(_MAX_BYTES + 1)
    if len(data) > _MAX_BYTES:
        _fail("Compose document exceeds the 4 MiB source limit")
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        _fail("Use a UTF-8 Compose document")
    json_input = source.suffix.lower() == ".json"
    syntax = _Input(text, json_input)
    root = syntax.mapping(syntax.root) or {}
    records = syntax.mapping(root["services"].value) if "services" in root else None
    if not records or not all(_valid_name(name) for name in records):
        _fail("Compose requires a nonempty services mapping with literal service names")
    if services is None:
        names = list(records)
    elif (isinstance(services, (tuple, list)) and services and all(_valid_name(name) for name in services)
          and len(set(services)) == len(services)):
        names = list(services)
    else:
        _fail("Choose a nonempty list of distinct Compose service names")
    if len(names) > _MAX_SERVICES:
        _fail("Choose at most 128 Compose services for one view")
    if missing := set(names) - records.keys():
        _fail("Compose services are missing: " + ", ".join(sorted(missing)))

    selected = set(names)
    nodes = {}
    links = defaultdict(list)
    count = 0
    for name in names:
        path = ("services", name)
        member = records[name]
        fields = syntax.mapping(member.value)
        if fields is None:
            _fail("Compose service definitions must be local mappings")
        profiles, unresolved = _service_profiles(syntax, fields, path)
        for declaration in _relationships(syntax, fields, path):
            count += 1
            if count > _MAX_DECLARATIONS:
                _fail("Compose relationship limit exceeded; choose a smaller service view")
            target = declaration.get("target")
            if declaration.get("reason"):
                unresolved.append(declaration)
            elif target not in selected:
                reason = "outside_selected_view" if target in records else "service_not_in_local_document"
                unresolved.append({**declaration, "reason": reason})
            elif target == name:
                unresolved.append({**declaration, "reason": "self_dependency"})
            else:
                links[name, target].append(declaration)
        nodes[name] = {
            **_evidence(path, member, "compose-service", service=name),
            "profiles": profiles,
            "unresolved_relationships": unresolved,
        }

    title_entry = root.get("name")
    declared_name = syntax.scalar(title_entry.value) if title_entry else None
    observations = [
        _evidence((key,), root[key], key, reason=reason)
        for key, reason in (("include", "cross_file_import"), ("jobs", "jobs_outside_service_view"))
        if key in root
    ]
    return Diagram(
        _service_nodes(names, nodes, links), _service_edges(links), id=id,
        title=title or (declared_name if _valid_name(declared_name) else "Compose service dependencies"),
        ThemeParams=ThemeParams(mode="minimal-technical"),
        LayoutParams=LayoutParams(algorithm="elk-layered", direction="LR", gap=28, rank_gap=88, snap=False),
        metadata={
            "source": {"kind": "compose-json" if json_input else "compose-yaml",
                       "sha256": sha256(data).hexdigest(), "services": names, "observations": observations},
            "arrow_meaning": "The source service declares a relationship to the target service.",
        },
    )
