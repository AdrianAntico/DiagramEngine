"""Typed public configuration generated from schema.json by tools/build_params.py."""
from dataclasses import dataclass
from typing import Literal

@dataclass(frozen=True)
class NodeParams:
    x: float | None = None
    y: float | None = None
    width: float = 180
    height: float = 90
    shape: Literal['rectangle', 'roundrect', 'ellipse', 'diamond', 'document', 'database', 'terminator', 'input-output', 'subprocess', 'internal-storage', 'preparation', 'off-page', 'cloud', 'manual-input', 'manual-operation', 'note', 'group', 'image', 'polygon', 'sector', 'path'] = 'roundrect'
    parent: str | int | None = None
    z_index: int = 0
    vertices: tuple[tuple[float, float], ...] | list[list[float] | tuple[float, float]] = ()
    sector_start: float = 0
    sector_sweep: float = 90
    sector_inner: float = 0.7
    path: str = ""
    clip_path: str = ""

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
    fill_end: str | None = None
    fill_middle: str | None = None
    fill_middle_position: float = 0.5
    fill_angle: float = 90
    fill_opacity: float = 1
    fill_end_opacity: float = 1
    glow_color: str | None = None
    glow_radius: float = 0
    fill_kind: Literal["linear", "radial"] = "linear"
    fill_stops: tuple[tuple[float, str, float], ...] | list[tuple[float, str, float] | list] = ()
    pattern_path: str = ''
    pattern_size: float = 12
    pattern_color: str | None = None
    pattern_opacity: float = 0.35
    mask_path: str = ''
    halo_color: str | None = None
    halo_radius: float = 0
    shadow_x: float = 0
    shadow_y: float = 0
    shadow_radius: float = 0
    shadow_color: str | None = None
    stroke_end: str | None = None
    label_angle: float = 0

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
    glow_color: str | None = None
    glow_radius: float = 0
    halo_color: str | None = None
    halo_radius: float = 0
    stroke_end: str | None = None
    label_color: str | None = None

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
    mode: Literal['paper', 'ink', 'holographic', 'glassmorphism', 'neon', 'hud', 'isometric', 'executive', 'scientific', 'minimal-technical'] = 'paper'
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
    algorithm: Literal['dagre', 'grid', 'elk-layered', 'elk-radial'] = 'dagre'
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
class BpmnParams:
    role: Literal['lane', 'participant', 'task', 'userTask', 'manualTask', 'serviceTask'] | None = None
    gateway_direction: Literal['Unspecified', 'Converging', 'Diverging', 'Mixed'] | None = None
    default_flow: str | None = None
    condition: str | None = None
    documentation: str | None = None
    duration: str | None = None

@dataclass(frozen=True)
class NodeContentParams:
    kind: Literal['plain', 'uml-class', 'uml-component', 'erd-entity', 'service', 'bpmn-task', 'bpmn-start', 'bpmn-end', 'bpmn-timer-catch', 'bpmn-gateway', 'bpmn-parallel-gateway', 'bpmn-inclusive-gateway'] = 'plain'
    details: str = ''
    footer: str = ''
    stereotype: str = ''


def _slide_reject(code, message):
    raise ValueError(code+': '+message)


class PptxFrameParams:
    """Component box in English Metric Units. Integers only; the diagram scales into this box."""

    def __init__(self, left, top, width, height, **extra):
        if extra:
            _slide_reject('SLIDES_FRAME', 'unknown field '+', '.join(sorted(extra)))
        for name, value, positive in (('left', left, False), ('top', top, False), ('width', width, True), ('height', height, True)):
            if type(value) is not int or value < 0 or (positive and value <= 0):
                _slide_reject('SLIDES_FRAME', name+' must be an integer EMU '+('greater than 0' if positive else 'greater than or equal to 0'))
        self.left, self.top, self.width, self.height = left, top, width, height

    def as_dict(self):
        return {'left': self.left, 'top': self.top, 'width': self.width, 'height': self.height}


class SlideExportParams:
    """How one component is written onto a slide. Omitted fields use these defaults."""

    def __init__(self, fallback='picture', picture=None, title=False, caption=False, alt_text=None, values='display', sidecar=True, **extra):
        if extra:
            _slide_reject('SLIDES_UNSUPPORTED', 'unknown SlideExportParams field '+', '.join(sorted(extra)))
        if fallback not in ('picture', 'refuse'):
            _slide_reject('SLIDES_UNSUPPORTED', "fallback must be 'picture' or 'refuse'")
        if picture is not None and type(picture) is not str:
            _slide_reject('SLIDES_PICTURE_REQUIRED', 'picture must be a PNG path or omitted')
        if type(title) is not bool or type(caption) is not bool or type(sidecar) is not bool:
            _slide_reject('SLIDES_UNSUPPORTED', 'title, caption and sidecar must be booleans')
        if alt_text is not None and type(alt_text) is not str:
            _slide_reject('SLIDES_UNSUPPORTED', 'alt_text must be text or omitted')
        if values not in ('display', 'exact'):
            _slide_reject('SLIDES_UNSUPPORTED', "values must be 'display' or 'exact'")
        self.fallback, self.picture, self.title, self.caption = fallback, picture, title, caption
        self.alt_text, self.values, self.sidecar = alt_text, values, sidecar

    def as_dict(self):
        return {'fallback': self.fallback, 'picture': self.picture, 'title': self.title, 'caption': self.caption, 'alt_text': self.alt_text, 'values': self.values, 'sidecar': self.sidecar}


class SlideTargetParams:
    """An existing .pptx file and a 0-based slide index. The slide is updated in place."""

    def __init__(self, path, index, **extra):
        if extra:
            _slide_reject('SLIDES_TARGET', 'unknown field '+', '.join(sorted(extra)))
        if type(path) is not str or not path.lower().endswith('.pptx'):
            _slide_reject('SLIDES_TARGET', 'path must be a .pptx file')
        if type(index) is not int or index < 0:
            _slide_reject('SLIDES_TARGET', 'index must be a 0-based integer')
        self.path, self.index = path, index

