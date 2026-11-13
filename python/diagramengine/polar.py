"""Typed inputs for native radial instrument composition."""
from dataclasses import dataclass


@dataclass(frozen=True)
class PolarPlacement:
    node: dict
    radius: float
    angle: float
    tangent: bool = False


@dataclass(frozen=True)
class PolarScaleParams:
    id: str
    radius: float
    start: float = 0
    sweep: float = 360
    divisions: int = 60
    major_every: int = 5
    tick_length: float = .04
    color: str = '#A2D9C9'
    labels: tuple[str, ...] = ()
    label_radius: float = .87
    font_size: float = 10
    arc: bool = True
    arc_caption: str = ''


@dataclass(frozen=True)
class PolarReadingParams:
    id: str
    value: float
    radius: float
    thickness: float = .04
    start: float = -120
    sweep: float = 240
    domain: tuple[float, float] = (0, 1)
    color: str = '#75DBC1'
    caption: str = ''
