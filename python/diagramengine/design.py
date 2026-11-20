"""Apply a reusable visual system through ordinary native style records."""

from copy import deepcopy
from dataclasses import asdict, dataclass
from math import floor

from . import Open, _config, _fail, _id, _key, _validate
from .params import EdgeStyleParams, LayoutParams, NodeStyleParams, ThemeParams


@dataclass(frozen=True)
class TypographyParams:
    """A typographic scale resolved to existing native node and edge fields."""

    body_size: float = 16
    scale: float = 1.2
    font_family: str | None = None
    heading_family: str | None = None
    annotation_family: str | None = None
    body_weight: int = 600
    heading_weight: int = 700


@dataclass(frozen=True)
class DesignSpacingParams:
    """Optional values consumed by existing layout and editing operations."""

    gap: float | None = None
    rank_gap: float | None = None
    padding: float | None = None
    header: float | None = None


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
    typography: TypographyParams | None = None
    spacing: DesignSpacingParams | None = None


def _typography(profile):
    if profile is None:
        return {}
    if not isinstance(profile, TypographyParams):
        _fail("Use the named TypographyParams constructor")
    if type(profile.scale) not in (int, float) or not 1 <= profile.scale <= 2:
        _fail("Typography scale must be between 1 and 2")
    _config(NodeStyleParams(font_size=profile.body_size), "NodeStyleParams")

    def patch(size, family, weight):
        # Use the same positive half-up rounding in both host languages.
        args = {"font_size": floor(size * 100 + 0.5) / 100, "font_weight": weight}
        if family is not None:
            args["font_family"] = family
        _config(NodeStyleParams(**args), "NodeStyleParams")
        return args

    body = profile.body_size
    heading = body * profile.scale
    annotation = body / profile.scale
    heading_face = profile.font_family if profile.heading_family is None else profile.heading_family
    annotation_face = profile.font_family if profile.annotation_family is None else profile.annotation_family
    annotation_patch = patch(annotation, annotation_face, profile.body_weight)
    caption = {key: value for key, value in annotation_patch.items() if key != "font_weight"}
    _config(EdgeStyleParams(**caption), "EdgeStyleParams")
    return {
        "body": patch(body, profile.font_family, profile.body_weight),
        "heading": patch(heading, heading_face, profile.heading_weight),
        "outer": patch(heading * profile.scale, heading_face, profile.heading_weight),
        "annotation": annotation_patch,
        "caption": caption,
    }


def _spacing(profile):
    if profile is None:
        return {}
    if not isinstance(profile, DesignSpacingParams):
        _fail("Use the named DesignSpacingParams constructor")
    fields = {name: value for name, value in asdict(profile).items() if value is not None}
    _config(LayoutParams(**fields), "LayoutParams")
    return fields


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


def _restyle_page(page, theme, node_styles, edge_style, typography, spacing, preserve_nodes, preserve_edges):
    kept_nodes = _preservation_keys(preserve_nodes, page["nodes"], "node")
    kept_edges = _preservation_keys(preserve_edges, page["edges"], "connection")
    if theme is not None:
        page["ThemeParams"] = deepcopy(theme)
    page["LayoutParams"].update(spacing)
    for node in page["nodes"]:
        if _key(node["id"]) in kept_nodes:
            continue
        publication_role = node["metadata"].get("publicationRole")
        if publication_role in ("editorial-heading", "editorial-context"):
            continue
        shape = node["NodeParams"]["shape"]
        role = shape if shape in ("group", "note") else (
            "technical" if node["NodeContentParams"]["kind"] != "plain" else "node"
        )
        region_style = {"section": "section", "relationship-link": "reference"}.get(publication_role) if isinstance(publication_role, str) else None
        style = node_styles.get(region_style) or node_styles[role]
        if style is not None:
            node["NodeStyleParams"] = deepcopy(style)
        if typography:
            if region_style == "section" or (role == "group" and node["NodeParams"]["parent"] is None):
                level = "outer"
            elif region_style == "reference" or role == "note":
                level = "annotation"
            elif role in ("group", "technical"):
                level = "heading"
            else:
                level = "body"
            node["NodeStyleParams"].update(typography[level])
    if edge_style is not None or typography:
        for edge in page["edges"]:
            if _key(edge["id"]) not in kept_edges:
                if edge_style is not None:
                    edge["EdgeStyleParams"] = deepcopy(edge_style)
                edge["EdgeStyleParams"].update(typography.get("caption", {}))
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
    typography = _typography(design.typography)
    spacing = _spacing(design.spacing)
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
            _restyle_page(page, theme, node_styles, edge_style, typography, spacing, (), ())
            for page in result["pages"]
        ]
        return result
    return _restyle_page(result, theme, node_styles, edge_style, typography, spacing,
                         preserve_nodes, preserve_edges)
