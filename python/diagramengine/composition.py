"""Data-only composition of trusted, separately exported analytical components."""
from dataclasses import asdict, dataclass, replace
from importlib.resources import files
import json
import re
from typing import Literal

from . import ComponentHTML, _fail, _id, _key, _render_native, Open


@dataclass(frozen=True)
class ComponentParams:
    """Place one owner-rendered HTML artifact against a DiagramEngine node."""

    id: str
    node: str | int
    kind: Literal["plot", "table", "text"]
    source: str
    title: str
    height: int = 300
    table_id: str = "te-grid"
    key_column: str | None = None
    series: int = 0
    filter_on_selection: bool = False


@dataclass(frozen=True)
class SelectionBinding:
    """Map an explicit analytical key to a typed diagram node ID."""

    key: str
    node: str | int


@dataclass(frozen=True)
class CompositionParams:
    """Configure the responsive panel fallback and initial linked selection."""

    min_width: int = 980
    initial_selection: str | None = None


def _record(value, constructor):
    if type(value) is constructor:
        return value
    if type(value) is not dict or set(value) != set(constructor.__dataclass_fields__):
        _fail("Invalid " + constructor.__name__)
    return constructor(**value)


def _text(value, label):
    if not isinstance(value, str) or not value.strip():
        _fail(label + " must be a nonempty string")


def _integer(value, minimum, maximum, label):
    if type(value) is not int or not minimum <= value <= maximum:
        _fail(f"{label} must be an integer from {minimum} to {maximum}")


def Composition(diagram, components, bindings=(), CompositionParams=None):
    """Create a single-page analytical composition with separately owned artifacts."""
    if isinstance(bindings, SelectionBinding):
        keys, nodes = bindings.key, bindings.node
        if isinstance(keys, (list, tuple)):
            if not isinstance(nodes, (list, tuple)) or len(keys) != len(nodes):
                _fail("SelectionBinding needs one node per key")
            bindings = [SelectionBinding(key, node) for key, node in zip(keys, nodes)]
        else:
            bindings = [bindings]
    return _compose(diagram, components, bindings, CompositionParams)


def _compose(diagram, components, bindings, options):
    document = Open(diagram)
    if document["format"] != "DiagramEngine":
        _fail("Composition requires one diagram")
    node_ids = {_key(node["id"]) for node in document["nodes"]}
    options = CompositionParams() if options is None else _record(options, CompositionParams)
    _integer(options.min_width, 320, 4096, "min_width")
    if not isinstance(components, (list, tuple)) or not components:
        _fail("Composition requires at least one ComponentParams")
    if not isinstance(bindings, (list, tuple)):
        _fail("bindings must be a sequence of SelectionBinding values")
    panels, component_ids, anchors = [], set(), set()
    owners = {"plot": "PlotEngine", "table": "TableEngine", "text": "TextEngine"}
    for value in components:
        if type(value) is dict and "owner" in value:
            fields = dict(value)
            owner = fields.pop("owner")
            panel = _record(fields, ComponentParams)
            if not isinstance(panel.kind, str) or panel.kind not in owners or owner != owners[panel.kind]:
                _fail("Component owner does not match its kind")
        else:
            panel = _record(value, ComponentParams)
        _id(panel.id)
        _id(panel.node)
        if not isinstance(panel.id, str) or panel.id in component_ids:
            _fail("Component IDs must be distinct strings")
        if _key(panel.node) not in node_ids or _key(panel.node) in anchors:
            _fail("Each component needs a distinct existing anchor node")
        if not isinstance(panel.kind, str) or panel.kind not in owners:
            _fail("Component kind must be plot, table or text")
        if not isinstance(panel.source, str) or not re.fullmatch(
            r"(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+[.]html", panel.source
        ):
            _fail("Component source must be a relative .html artifact path")
        _text(panel.title, "Component title")
        _integer(panel.height, 100, 1600, "Component height")
        _integer(panel.series, 0, 255, "Plot series")
        if not isinstance(panel.table_id, str) or not re.fullmatch(r"[A-Za-z][A-Za-z0-9_-]{0,63}", panel.table_id):
            _fail("Invalid TableEngine grid ID")
        if panel.key_column is not None:
            if panel.kind != "table":
                _fail("key_column applies only to a table")
            _text(panel.key_column, "Table key column")
        if type(panel.filter_on_selection) is not bool or (panel.filter_on_selection and panel.key_column is None):
            _fail("filter_on_selection requires a linked table key column")
        if (panel.kind != "plot" and panel.series != 0 or
                panel.kind != "table" and panel.table_id != "te-grid"):
            _fail("Component-specific options do not match the component kind")
        component_ids.add(panel.id)
        anchors.add(_key(panel.node))
        panels.append({**asdict(panel), "owner": owners[panel.kind]})
    links, keys, linked_nodes = [], set(), set()
    for value in bindings:
        binding = _record(value, SelectionBinding)
        _text(binding.key, "Selection key")
        _id(binding.node)
        node = _key(binding.node)
        if binding.key in keys or node in linked_nodes or node in anchors or node not in node_ids:
            _fail("Selection bindings require distinct keys and distinct existing non-panel nodes")
        keys.add(binding.key)
        linked_nodes.add(node)
        links.append(asdict(binding))
    if options.initial_selection is not None:
        _text(options.initial_selection, "Initial selection")
        if options.initial_selection not in keys:
            _fail("Initial selection is not a declared key")
    return {"format": "DiagramEngineComposition", "version": 1, "diagram": document,
            "components": panels, "bindings": links, "options": asdict(options)}


def _open_composition(value):
    if (set(value) != {"format", "version", "diagram", "components", "bindings", "options"}
            or type(value["version"]) is not int or value["version"] != 1
            or not isinstance(value["components"], list)
            or any(type(panel) is not dict or "owner" not in panel for panel in value["components"])):
        _fail("Unsupported analytical composition")
    return _compose(value["diagram"], value["components"], value["bindings"], value["options"])


def UpdateComponent(composition, id: str, *, source: str | None = None,
                    title: str | None = None, height: int | None = None):
    """Return a composition with one component's artifact or presentation changed."""
    _text(id, "Component ID")
    result = Open(composition)
    if result["format"] != "DiagramEngineComposition":
        _fail("UpdateComponent requires an analytical composition")
    for index, record in enumerate(result["components"]):
        if record["id"] == id:
            panel = ComponentParams(**{k: v for k, v in record.items() if k != "owner"})
            changes = {k: v for k, v in {"source": source, "title": title, "height": height}.items()
                       if v is not None}
            result["components"][index] = {**asdict(replace(panel, **changes)), "owner": record["owner"]}
            return Open(result)
    _fail("Unknown component ID")


def _render_composition(value, assets, mode):
    document = value["diagram"]
    template = files(__package__).joinpath("assets/composition.html").read_text(encoding="utf-8")
    payload = {k: value[k] for k in ("components", "bindings", "options")}
    linked = {_key(link["node"]) for link in value["bindings"]}
    payload["labels"] = [{"id": node["id"], "label": node["label"]}
                         for node in document["nodes"] if _key(node["id"]) in linked]
    manifest = json.dumps(payload, ensure_ascii=True, allow_nan=False).replace("<", "\\u003c")
    replacements = {"DIAGRAM": str(_render_native(document, assets, mode)),
                    "MANIFEST": manifest}
    return ComponentHTML(re.sub(r"<!-- (DIAGRAM|MANIFEST) -->",
                                lambda match: replacements[match[1]], template))
