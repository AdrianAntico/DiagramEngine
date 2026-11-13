"""Typed inputs for deterministic projection into editable native diagrams."""
from dataclasses import dataclass
from typing import Literal


@dataclass(frozen=True)
class ProjectionEmitterParams:
    position: tuple[float, float, float]
    radius: float
    color: str = '#79E7FF'
    intensity: float = 1
    parent: str | None = None


@dataclass(frozen=True)
class ProjectionShadowParams:
    elevation: float = 0
    color: str = '#07111F'
    opacity: float = .4
    layer: int = 160


@dataclass(frozen=True)
class ProjectionMaterialParams:
    reflection: float = .34
    rim: float = .52
    opacity: float = 1
    tint: str = '#CCEFFF'


@dataclass(frozen=True)
class ProjectionLightParams:
    direction: tuple[float, float, float] = (.36, .45, .82)
    ambient: float = .53
    diffuse: float = .47
    emitters: tuple[ProjectionEmitterParams, ...] = ()
    shadow: ProjectionShadowParams | None = None


@dataclass(frozen=True)
class ProjectionParams:
    mode: Literal['isometric', 'oblique', 'perspective'] = 'isometric'
    azimuth: float = 45
    elevation: float = 35.26438968
    zoom: float = 1
    distance: float = 1000
    origin: tuple[float, float] = (0, 0)
    focus: tuple[float, float, float] = (0, 0, 0)
    occlusion: Literal['painter', 'opaque'] = 'painter'
    layer: int = 0
    layer_step: float = 1
    lighting: ProjectionLightParams | None = None


@dataclass(frozen=True)
class SurfaceParams:
    id: str
    face: Literal['top', 'bottom', 'front', 'back', 'right', 'left']
    rect: tuple[float, float, float, float]
    label: str = ''
    fill: str = '#183453'
    outline: str = '#83D5FF'
    label_angle: float = 0
    path: str = ''
    fill_opacity: float = 1


@dataclass(frozen=True)
class SurfacePort:
    """Editable connector site at normalized coordinates on a solid's face."""
    id: str
    face: Literal['top', 'bottom', 'front', 'back', 'right', 'left']
    uv: tuple[float, float]
    color: str = '#79E7FF'


@dataclass(frozen=True)
class SurfaceWaypoint:
    part: str
    face: Literal['top', 'bottom', 'front', 'back', 'right', 'left']
    uv: tuple[float, float]


@dataclass(frozen=True)
class ProjectedRoute:
    id: str
    source: str
    target: str
    points: tuple[tuple[float, float, float], ...] = ()
    color: str = '#71E5FF'
    width: float = 2
    parent: str | None = None
    surface_points: tuple[SurfaceWaypoint, ...] = ()
    glow: float = 0
    end_color: str | None = None


@dataclass(frozen=True)
class InstrumentParams:
    bay: int
    kind: Literal['gauge', 'counter', 'status', 'waveform']
    values: tuple[float, ...] = ()
    domain: tuple[float, float] = (0, 1)
    text: str = ''
    color: str = '#80E8FF'


@dataclass(frozen=True)
class EquipmentParams:
    kind: Literal['compute', 'storage', 'network', 'power'] = 'compute'
    bays: int = 6
    face: Literal['top', 'bottom', 'front', 'back', 'right', 'left'] = 'front'
    bay_kinds: tuple[Literal['compute', 'storage', 'network', 'power'], ...] = ()
    waveform: tuple[float, ...] = ()
    waveform_domain: tuple[float, float] = (0, 1)
    bay_gap: float = .28
    panel_fill: str = '#203957'
    bay_inset: float = .12
    recess: float = 0
    bay_depth: float = 0
    module_scale: tuple[float, float] = (1, 1)
    displays: tuple[InstrumentParams, ...] = ()


@dataclass(frozen=True)
class CircuitParams:
    id: str
    face: Literal['top', 'bottom', 'front', 'back', 'right', 'left']
    rect: tuple[float, float, float, float]
    branches: int = 4
    color: str = '#57D9EC'


@dataclass(frozen=True)
class SpatialPart:
    id: str
    position: tuple[float, float, float] = (0, 0, 0)
    size: tuple[float, float, float] = (80, 80, 80)
    rotation: tuple[float, float, float] = (0, 0, 0)
    scale: tuple[float, float, float] = (1, 1, 1)
    parent: str | None = None
    label: str = ''
    kind: Literal['solid', 'group', 'junction'] = 'solid'
    material: str = '#466E9D'
    outline: str = '#78CAED'
    attachments: tuple[SurfaceParams, ...] = ()
    equipment: EquipmentParams | None = None
    depth_bias: float = 0
    visibility: Literal['camera', 'all'] = 'camera'
    circuits: tuple[CircuitParams, ...] = ()
    finish: ProjectionMaterialParams | None = None
    surface_ports: tuple[SurfacePort, ...] = ()
