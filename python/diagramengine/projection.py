"""Typed inputs for deterministic projection into editable native diagrams."""
from dataclasses import dataclass
from typing import Literal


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
class ProjectedRoute:
    id: str
    source: str
    target: str
    points: tuple[tuple[float, float, float], ...]
    color: str = '#71E5FF'
    width: float = 2
    parent: str | None = None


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


@dataclass(frozen=True)
class SpatialPart:
    id: str
    position: tuple[float, float, float] = (0, 0, 0)
    size: tuple[float, float, float] = (80, 80, 80)
    rotation: tuple[float, float, float] = (0, 0, 0)
    scale: tuple[float, float, float] = (1, 1, 1)
    parent: str | None = None
    label: str = ''
    kind: Literal['solid', 'group'] = 'solid'
    material: str = '#466E9D'
    outline: str = '#78CAED'
    attachments: tuple[SurfaceParams, ...] = ()
    equipment: EquipmentParams | None = None
    depth_bias: float = 0
    visibility: Literal['camera', 'all'] = 'camera'
