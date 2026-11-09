"""Typed public configuration generated from schema.json by tools/build_params.py."""
from dataclasses import dataclass

@dataclass(frozen=True)
class NodeParams:
    x: float | None = None
    y: float | None = None
    width: float = 180
    height: float = 90
    shape: str = 'roundrect'
    parent: str | int | None = None
    z_index: int = 0

@dataclass(frozen=True)
class NodeStyleParams:
    fill: str | None = None
    color: str | None = None
    border_color: str | None = None
    border_width: float = 1.5
    border_style: str = 'solid'
    font_size: float = 14
    font_family: str | None = None
    font_weight: int = 600
    opacity: float = 1
    shadow: bool = True
    radius: float = 12

@dataclass(frozen=True)
class EdgeParams:
    direction: str = 'directed'
    routing: str = 'curve'
    arrowhead: str = 'triangle'
    arrow_size: float = 8
    source_port: str | None = None
    target_port: str | None = None
    z_index: int = 0

@dataclass(frozen=True)
class EdgeStyleParams:
    color: str | None = None
    width: float = 2
    dash: str = 'solid'
    font_size: float = 12
    font_family: str | None = None
    opacity: float = 1

@dataclass(frozen=True)
class ImageParams:
    src: str = ''
    alt: str = ''
    fit: str = 'contain'

@dataclass(frozen=True)
class Port:
    id: str
    side: str = 'right'
    offset: float = 0.5
    label: str = ''
    direction: str = 'both'

@dataclass(frozen=True)
class ThemeParams:
    mode: str = 'paper'
    accent: str | None = None
    background: str | None = None
    foreground: str | None = None
    muted: str | None = None
    grid_color: str | None = None
    font_family: str = 'Inter,system-ui,sans-serif'
    node_background: str | None = None
    selection_color: str | None = None

@dataclass(frozen=True)
class LayoutParams:
    algorithm: str = 'dagre'
    direction: str = 'LR'
    gap: float = 40
    rank_gap: float = 80
    columns: int = 3
    snap: bool = True
    grid: float = 20
    fit_groups: bool = True
    padding: float = 28
    header: float = 40

@dataclass(frozen=True)
class EditorParams:
    editable: bool = True
    toolbar: bool = True
    inspector: bool = True
    minimap: bool = True
    height: int = 680
    palette: bool = True
    grid_visible: bool = True
    guides: bool = True

@dataclass(frozen=True)
class InteractionParams:
    min_zoom: float = 0.15
    max_zoom: float = 3
    pan: bool = True
    selection: bool = True
    connectable: bool = True

@dataclass(frozen=True)
class ViewportParams:
    x: float = 0
    y: float = 0
    zoom: float = 1

