"""Typed public configuration generated from schema.json by tools/build_params.py."""
from dataclasses import dataclass
from typing import Literal

@dataclass(frozen=True)
class NodeParams:
    x: float | None = None
    y: float | None = None
    width: float = 180
    height: float = 90
    shape: Literal['rectangle', 'roundrect', 'ellipse', 'diamond', 'document', 'database', 'terminator', 'input-output', 'subprocess', 'internal-storage', 'preparation', 'off-page', 'cloud', 'manual-input', 'manual-operation', 'note', 'group', 'image'] = 'roundrect'
    parent: str | int | None = None
    z_index: int = 0

@dataclass(frozen=True)
class NodeStyleParams:
    fill: str | None = None
    color: str | None = None
    border_color: str | None = None
    border_width: float = 1.5
    border_style: Literal['solid', 'dashed', 'dotted'] = 'solid'
    font_size: float = 14
    font_family: str | None = None
    font_weight: int = 600
    opacity: float = 1
    shadow: bool = True
    radius: float = 12

@dataclass(frozen=True)
class EdgeParams:
    'Connector configuration. Waypoints are ordered diagram-coordinate (x, y) pairs. Empty uses automatic routing.'
    direction: Literal['directed', 'undirected', 'bidirectional'] = 'directed'
    routing: Literal['curve', 'straight', 'orthogonal'] = 'curve'
    arrowhead: Literal['triangle', 'arrow', 'circle', 'none'] = 'triangle'
    arrow_size: float = 8
    source_port: str | None = None
    target_port: str | None = None
    z_index: int = 0
    label_offset_x: float = 0
    label_offset_y: float = 0
    waypoints: tuple[tuple[float, float], ...] | list[list[float] | tuple[float, float]] = ()

@dataclass(frozen=True)
class EdgeStyleParams:
    color: str | None = None
    width: float = 2
    dash: Literal['solid', 'dashed', 'dotted'] = 'solid'
    font_size: float = 12
    font_family: str | None = None
    opacity: float = 1

@dataclass(frozen=True)
class ImageParams:
    src: str = ''
    alt: str = ''
    fit: Literal['contain', 'cover'] = 'contain'

@dataclass(frozen=True)
class Port:
    'Named attachment. Nonempty value_type values must match across an edge. max_connections counts distinct incident edges: None is unlimited, zero blocks this named port. Default node attachments are separate and untyped.'
    id: str
    side: Literal['left', 'right', 'top', 'bottom'] = 'right'
    offset: float = 0.5
    label: str = ''
    direction: Literal['input', 'output', 'both'] = 'both'
    value_type: str = ''
    max_connections: int | None = None

@dataclass(frozen=True)
class ThemeParams:
    mode: Literal['paper', 'ink'] = 'paper'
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
    algorithm: Literal['dagre', 'grid', 'elk-layered'] = 'dagre'
    direction: Literal['LR', 'TB', 'RL', 'BT'] = 'LR'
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

@dataclass(frozen=True)
class NodeContentParams:
    kind: Literal['plain', 'uml-class', 'uml-component', 'erd-entity', 'service', 'bpmn-task', 'bpmn-start', 'bpmn-end', 'bpmn-gateway'] = 'plain'
    details: str = ''
    footer: str = ''
    stereotype: str = ''

