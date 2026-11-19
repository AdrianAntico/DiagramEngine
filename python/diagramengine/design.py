"""Apply a reusable visual system through ordinary native style records."""

from copy import deepcopy
from dataclasses import dataclass

from . import Open, _config, _fail, _id, _key, _validate
from .params import EdgeStyleParams, NodeStyleParams, ThemeParams


@dataclass(frozen=True)
class DesignParams:
    """Complete native style records by visual role. Omitted roles keep their records."""

    theme: ThemeParams | None = None
    node_style: NodeStyleParams | None = None
    group_style: NodeStyleParams | None = None
    note_style: NodeStyleParams | None = None
    technical_style: NodeStyleParams | None = None
    edge_style: EdgeStyleParams | None = None
    section_style: NodeStyleParams | None = None
    reference_style: NodeStyleParams | None = None


def _preservation_keys(values, items, kind):
    if not isinstance(values, (list, tuple)):
        _fail(f"Preserved {kind} identities require a list or tuple")
    for identity in values:
        _id(identity)
    keys = {_key(identity) for identity in values}
    if len(keys) != len(values):
        _fail(f"Preserved {kind} identities must be distinct")
    if keys and not keys <= {_key(item["id"]) for item in items}:
        _fail(f"Unknown preserved {kind} identity")
    return keys


def _restyle_page(page, theme, node_styles, edge_style, preserve_nodes, preserve_edges):
    kept_nodes = _preservation_keys(preserve_nodes, page["nodes"], "node")
    kept_edges = _preservation_keys(preserve_edges, page["edges"], "connection")
    if theme is not None:
        page["ThemeParams"] = deepcopy(theme)
    for node in page["nodes"]:
        if _key(node["id"]) in kept_nodes:
            continue
        shape = node["NodeParams"]["shape"]
        role = shape if shape in ("group", "note") else (
            "technical" if node["NodeContentParams"]["kind"] != "plain" else "node"
        )
        publication_role = node["metadata"].get("publicationRole")
        region_style = {"section": "section", "relationship-link": "reference"}.get(publication_role) if isinstance(publication_role, str) else None
        style = node_styles.get(region_style) or node_styles[role]
        if style is not None:
            node["NodeStyleParams"] = deepcopy(style)
    if edge_style is not None:
        for edge in page["edges"]:
            if _key(edge["id"]) not in kept_edges:
                edge["EdgeStyleParams"] = deepcopy(edge_style)
    return _validate(page)


def Restyle(document, design: DesignParams, *, preserve_nodes=(), preserve_edges=(), preserve_original=True):
    """Apply a design to a detached diagram or every page, preserving all other records."""

    if not isinstance(design, DesignParams):
        _fail("Use the named DesignParams constructor")
    if not isinstance(preserve_nodes, (list, tuple)) or not isinstance(preserve_edges, (list, tuple)):
        _fail("Preserved identities require lists or tuples")
    theme = None if design.theme is None else _config(design.theme, "ThemeParams")
    node_styles = {
        role: None if style is None else _config(style, "NodeStyleParams")
        for role, style in (
            ("node", design.node_style), ("group", design.group_style),
            ("note", design.note_style), ("technical", design.technical_style),
            ("section", design.section_style), ("reference", design.reference_style),
        )
    }
    edge_style = None if design.edge_style is None else _config(design.edge_style, "EdgeStyleParams")
    if type(preserve_original) is not bool:
        _fail("preserve_original must be a boolean")
    result = Open(document)
    if result["format"] == "DiagramEngineComposition":
        _fail("Restyle the native diagrams within a composition separately")
    if result["format"] == "DiagramEngineDocument":
        if preserve_nodes or preserve_edges:
            _fail("Preserve page-local identities by restyling each page separately")
        index = result["pages"][0]["metadata"].get("publicationIndex")
        source = index.get("source") if isinstance(index, dict) and index.get("version") == 1 else None
        result["pages"] = [
            page if preserve_original and page["id"] == source else
            _restyle_page(page, theme, node_styles, edge_style, (), ()) for page in result["pages"]
        ]
        return result
    return _restyle_page(result, theme, node_styles, edge_style, preserve_nodes, preserve_edges)
