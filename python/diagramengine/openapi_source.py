"""Read request and response contract relationships into the native diagram model."""

from collections import defaultdict, deque
from hashlib import sha256
import json
from pathlib import Path
import re
from urllib.parse import unquote

from . import Diagram, Edge, Node, _fail
from .params import EdgeParams, EdgeStyleParams, LayoutParams, NodeParams, NodeStyleParams, ThemeParams


_MAX_BYTES = 24 * 1024 * 1024
_METHODS = ("get", "put", "post", "delete", "options", "head", "patch", "trace")
_RESPONSE_CODE = re.compile(r"(?:default|[1-5](?:[0-9]{2}|XX))")
_COMPONENTS = {"schema": "schemas", "request": "requestBodies", "response": "responses"}
_SCHEMA_ITEMS = ("additionalProperties", "items", "not")
_SCHEMA_ARRAYS = ("allOf", "anyOf", "oneOf")
_EXTRA_ITEMS = ("contains", "contentSchema", "else", "if", "propertyNames", "then",
                "unevaluatedItems", "unevaluatedProperties")
_DIALECTS = {"https://spec.openapis.org/oas/3.1/dialect/base", "https://json-schema.org/draft/2020-12/schema"}


def _pointer(parts):
    return "/" + "/".join(str(key).replace("~", "~0").replace("/", "~1") for key in parts)


def _identity(kind, path):
    return f"oas-{kind}:" + sha256(_pointer(path).encode("utf-8")).hexdigest()


def _object(items):
    value = {}
    for name, item in items:
        if name in value:
            _fail("OpenAPI JSON object contains duplicate keys")
        value[name] = item
    return value


def _invalid_constant(_):
    _fail("Use standard JSON numbers in the OpenAPI document")


def _mapping(value):
    return value if isinstance(value, dict) else {}


def _target(ref, kind, components):
    if not ref.startswith("#"):
        return None, "external_or_non_pointer_reference"
    if re.search(r"%(?![A-Fa-f0-9]{2})", ref):
        return None, "invalid_pointer"
    try:
        decoded = unquote(ref[1:], errors="strict")
    except UnicodeDecodeError:
        return None, "invalid_pointer"
    if not decoded.startswith("/"):
        return None, "external_or_non_pointer_reference"
    if re.search(r"~(?![01])", decoded):
        return None, "invalid_pointer"
    parts = tuple(key.replace("~1", "/").replace("~0", "~") for key in decoded[1:].split("/"))
    if len(parts) != 3 or parts[:2] != ("components", _COMPONENTS[kind]):
        return None, "outside_supported_component_scope"
    if parts not in components:
        return None, "component_missing"
    return parts, None


def _schema_refs(value, path, reference_siblings, based_here=True):
    """Visit schema positions, with examples and annotations outside this traversal."""
    if not isinstance(value, dict):
        return
    references = ("$ref",)
    items, arrays, maps = _SCHEMA_ITEMS, _SCHEMA_ARRAYS, ("properties",)
    if reference_siblings:
        if "$schema" in value and (type(value["$schema"]) is not str or value["$schema"] not in _DIALECTS):
            yield (*path, "$schema"), value["$schema"], "schema", "unsupported_schema_dialect"
            return
        based_here = based_here and "$id" not in value
        references += ("$dynamicRef", "$recursiveRef")
        items += _EXTRA_ITEMS
        arrays += ("prefixItems",)
        maps += ("dependentSchemas", "patternProperties")
    for field in references:
        if field in value:
            reason = ("dynamic_or_recursive_reference" if field != "$ref" else
                      None if based_here else "schema_resource_scope")
            yield (*path, field), value[field], "schema", reason
    if "$ref" in value and not reference_siblings:
        return
    for field in items:
        yield from _schema_refs(value.get(field), (*path, field), reference_siblings, based_here)
    for field in arrays:
        alternatives = value.get(field)
        if isinstance(alternatives, list):
            for index, item in enumerate(alternatives):
                yield from _schema_refs(item, (*path, field, index), reference_siblings, based_here)
    for field in maps:
        for key, item in _mapping(value.get(field)).items():
            yield from _schema_refs(item, (*path, field, key), reference_siblings, based_here)


def _body_refs(value, path, kind, reference_siblings, inline):
    if not isinstance(value, dict):
        return
    if "$ref" in value:
        yield (*path, "$ref"), value["$ref"], kind, None
        return
    for media_type, media in _mapping(value.get("content")).items():
        schema = _mapping(media).get("schema")
        location = (*path, "content", media_type, "schema")
        is_inline = ((isinstance(schema, dict) and "$ref" not in schema) or
                     (reference_siblings and type(schema) is bool))
        if inline is not None and is_inline:
            inline[location] = (f"inline-{kind}", schema)
        else:
            yield from _schema_refs(schema, location, reference_siblings)


def _operation_refs(value, path, reference_siblings, inline):
    yield from _body_refs(value.get("requestBody"), (*path, "requestBody"), "request", reference_siblings, inline)
    for code, response in _mapping(value.get("responses")).items():
        if _RESPONSE_CODE.fullmatch(code):
            yield from _body_refs(response, (*path, "responses", code), "response", reference_siblings, inline)


def ImportOpenAPI(
    path: str | Path,
    operations: list[str] | tuple[str, ...],
    *,
    id: str | int = "openapi-contract",
    title: str | None = None,
    include_inline: bool = False,
) -> dict:
    """Map explicitly selected OpenAPI 3.0/3.1 JSON operations to local body contracts.

    Select operation IDs. Edges record local request, response and schema
    references with the exact JSON pointer and original reference string.
    Request include_inline to make inline media schemas separate native
    nodes. References outside this view stay in the observations. No schema
    validation, endpoint calls or external resolution take place.
    """
    if (not isinstance(operations, (tuple, list)) or not 1 <= len(operations) <= 64 or
            any(type(value) is not str or not value for value in operations) or
            len(set(operations)) != len(operations)):
        _fail("Choose 1 to 64 distinct OpenAPI operation IDs")
    if type(include_inline) is not bool:
        _fail("OpenAPI include_inline must be boolean")
    with Path(path).open("rb") as source:
        data = source.read(_MAX_BYTES + 1)
    if len(data) > _MAX_BYTES:
        _fail("OpenAPI JSON exceeds the 24 MiB source limit")
    try:
        root = json.loads(data.decode("utf-8-sig"), object_pairs_hook=_object, parse_constant=_invalid_constant)
    except (UnicodeDecodeError, json.JSONDecodeError, RecursionError):
        _fail("Use a valid UTF-8 OpenAPI JSON document")
    version = _mapping(root).get("openapi")
    if not isinstance(version, str) or not re.fullmatch(r"3\.[01]\.\d+", version):
        _fail("OpenAPI intake supports JSON versions 3.0 and 3.1")
    reference_siblings = version.startswith("3.1.")
    dialect = root.get("jsonSchemaDialect")
    if reference_siblings and dialect is not None and (type(dialect) is not str or dialect not in _DIALECTS):
        _fail("Use the standard OpenAPI or JSON Schema 2020-12 dialect for contract intake")

    remaining = set(operations)
    selected = {}
    for uri, path_item in _mapping(root.get("paths")).items():
        if not uri.startswith("/"):
            continue
        for method in _METHODS:
            operation = _mapping(_mapping(path_item).get(method))
            key = operation.get("operationId")
            if not isinstance(key, str) or key not in remaining:
                continue
            if key in selected:
                _fail("A selected OpenAPI operation ID has more than one declaration")
            selected[key] = (("paths", uri, method), operation)
    if missing := remaining - selected.keys():
        _fail("OpenAPI operations are missing: " + ", ".join(sorted(missing)))
    components = {
        ("components", bucket, name): (kind, value)
        for kind, bucket in _COMPONENTS.items()
        for name, value in _mapping(_mapping(root.get("components")).get(bucket)).items()
        if isinstance(value, dict) or kind == "schema" and type(value) is bool
    }
    items = {location: ("operation", value) for location, value in (selected[key] for key in operations)}
    pending = deque(items)
    links = defaultdict(list)
    nodes = []
    ref_count = 0
    styles = {
        "operation": NodeStyleParams(fill="#142E46", color="#FFFFFF", border_color="#3D6585",
                                     font_size=14, shadow=False),
        "schema": NodeStyleParams(fill="#E5F5F1", color="#133C3A", border_color="#4C918D",
                                  font_size=14, shadow=False),
        "request": NodeStyleParams(fill="#FAEFE2", color="#452B16", border_color="#A48056",
                                   font_size=14, shadow=False),
        "response": NodeStyleParams(fill="#EAF0FA", color="#273E69", border_color="#738EB6",
                                    font_size=14, shadow=False),
    }
    while pending:
        location = pending.popleft()
        kind, value = items[location]
        inline = {} if include_inline else None
        style = kind
        if kind == "operation":
            refs = _operation_refs(value, location, reference_siblings, inline)
            operation_id = value["operationId"]
            label = location[-1].upper() + "  " + operation_id.rsplit("/", 1)[-1]
            details = {"operation_id": operation_id, "method": location[-1].upper(), "path": location[-2]}
        elif kind.startswith("inline-"):
            role = kind.removeprefix("inline-")
            media_type = location[-2]
            status = location[-4] if role == "response" and location[0] == "paths" else None
            heading = f"HTTP {status}" if status else f"{role.capitalize()} body"
            label = heading + "\n" + media_type
            style = role
            refs = _schema_refs(value, location, reference_siblings)
            details = {"inline_body": role, "media_type": media_type}
            if status:
                details["response_status"] = status
            schema_type = _mapping(value).get("type")
            if type(schema_type) is str or (isinstance(schema_type, list) and all(type(v) is str for v in schema_type)):
                details["schema_type"] = schema_type
            elif type(value) is bool:
                details["boolean_schema"] = value
        else:
            refs = (_schema_refs(value, location, reference_siblings) if kind == "schema" else
                    _body_refs(value, location, kind, reference_siblings, inline))
            label = location[-1]
            details = {"component_kind": _COMPONENTS[kind]}
        unresolved = []
        try:
            for pointer, ref, expected, reason in refs:
                ref_count += 1
                evidence = {"pointer": _pointer(pointer), "reference": ref if type(ref) is str else None,
                            "kind": expected}
                if type(ref) is not str:
                    destination, reason = None, "invalid_reference"
                elif reason:
                    destination = None
                else:
                    destination, reason = _target(ref, expected, components)
                if destination is None:
                    unresolved.append({**evidence, "reason": reason})
                else:
                    links[location, destination].append(evidence)
                    if destination not in items:
                        items[destination] = components[destination]
                        pending.append(destination)
                if len(items) > 256 or len(links) > 1200 or ref_count > 4000:
                    _fail("OpenAPI contract graph exceeds its scope limits; select fewer operations")
        except RecursionError:
            _fail("OpenAPI schema nesting exceeds the traversal limit")
        for body, payload in (inline or {}).items():
            items[body] = payload
            pending.append(body)
            links[location, body].append({"pointer": _pointer(body), "kind": "inline-body"})
            if len(items) > 256 or len(links) > 1200:
                _fail("OpenAPI contract graph exceeds its scope limits; select fewer operations")
        nodes.append(Node(
            _identity("item", location), label,
            NodeParams=NodeParams(width=max(160, min(350, max(map(len, label.split("\n"))) * 8 + 34)),
                                  height=70 if kind.startswith("inline-") else 56),
            NodeStyleParams=styles[style],
            metadata={"source_pointer": _pointer(location), **details, "unresolved_references": unresolved},
        ))
    edge_style = EdgeStyleParams(color="#487D86", width=1.6, opacity=.82)
    edges = [
        Edge(_identity("ref", (*start, "", *end)), _identity("item", start), _identity("item", end),
             EdgeParams=EdgeParams(direction="directed", routing="orthogonal"), EdgeStyleParams=edge_style,
             metadata={"kind": ("openapi-inline-body" if evidence[0]["kind"] == "inline-body" else
                                "openapi-local-component-reference"), "references": evidence})
        for (start, end), evidence in links.items()
    ]
    info = _mapping(root.get("info"))
    name = info.get("title") if isinstance(info.get("title"), str) else None
    return Diagram(
        nodes, edges, id=id, title=title or name or "OpenAPI operation contracts",
        ThemeParams=ThemeParams(mode="minimal-technical"),
        LayoutParams=LayoutParams(algorithm="elk-layered", direction="LR", gap=25, rank_gap=78, snap=False),
        metadata={
            "source": {"kind": "openapi-json", "version": version, "sha256": sha256(data).hexdigest(),
                       "operation_ids": list(operations), **({"include_inline": True} if include_inline else {})},
            "arrow_meaning": ("The source declares an inline body or local reference to the target contract."
                              if include_inline else
                              "The source operation or component declares a local reference to the target contract."),
        },
    )
