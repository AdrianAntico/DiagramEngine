"""Scene3D constructors.

One record format. Scene3D() returns a plain DiagramEngineScene3D document.
ValidateScene3D and Export call the shared kernel. Save uses DiagramEngine's
canonical JSON writer, with scene3d numbers matched to the R writer.
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Literal, Mapping, Sequence

Units = Literal['mm', 'cm', 'm', 'in']
Theme = Literal['dark', 'light']
Glow = Literal['power']
MeshFormat = Literal['gltf', 'glb', 'step']
Direction = Literal['cw', 'ccw']
Branch = Literal[1, -1]
Cycle = Literal[360, 720]
Side = Literal['left', 'right']
Anchor = Literal['start', 'middle', 'end']
Weight = Literal[400, 500, 600, 700]
Bind = Literal['angle']
Role = Literal['section', 'outline', 'schematic', 'symbol', 'label', 'projection', 'detail']
Style = Literal['hatchA', 'hatchB', 'hatchC', 'solid', 'moving', 'outline', 'hidden', 'center', 'fluid', 'thin', 'bold', 'fill']


def _fail(message):
    raise ValueError('DIAGRAMENGINE: ' + message)


def _seq(value, what):
    if isinstance(value, (str, bytes)) or not isinstance(value, Sequence):
        _fail(what + ' must be a sequence')
    return tuple(value)


def _nums(value, what):
    if value is None:
        return None
    items = _seq(value, what)
    out = []
    for item in items:
        if isinstance(item, bool) or not isinstance(item, (int, float)):
            _fail(what + ' must be numbers')
        out.append(item)
    return out


def _ints(value, what):
    if value is None:
        return None
    items = _seq(value, what)
    out = []
    for item in items:
        if isinstance(item, bool) or not isinstance(item, (int, float)):
            _fail(what + ' must be integers')
        if isinstance(item, float):
            if not item.is_integer():
                _fail(what + ' must be integers')
            item = int(item)
        out.append(item)
    return out


def _pts(value, what):
    if value is None:
        return None
    return [_nums(point, what) for point in _seq(value, what)]


def _obj(pairs):
    return {key: value for key, value in pairs if value is not None}


def _opt(value, kind, message):
    if value is not None and not isinstance(value, kind):
        _fail(message)
    return value


def _many(value, kind, message):
    if value is None:
        return None
    items = _seq(value, message)
    if not all(isinstance(item, kind) for item in items):
        _fail(message)
    return items


@dataclass(frozen=True)
class Scene3DMetaParams:
    id: str
    title: str
    units: Units = 'mm'
    subtitle: str | None = None
    theme: Theme | None = None
    description: str | None = None
    xray: bool | None = None

    def record(self):
        return _obj((
            ('id', self.id), ('title', self.title), ('subtitle', self.subtitle), ('units', self.units),
            ('theme', self.theme), ('description', self.description), ('xray', self.xray)))


@dataclass(frozen=True)
class Scene3DMaterialParams:
    color: str
    metal: float | None = None
    gloss: float | None = None
    spec: float | None = None

    def record(self):
        return _obj((('color', self.color), ('metal', self.metal), ('gloss', self.gloss), ('spec', self.spec)))


@dataclass(frozen=True)
class Scene3DAssembly:
    id: str
    label: str
    parent: str | None = None
    expanded: bool | None = None

    def record(self):
        out = {'id': self.id, 'label': self.label, 'parent': self.parent}
        if self.expanded is not None:
            out['expanded'] = self.expanded
        return out


@dataclass(frozen=True)
class Scene3DFloor:
    y: float | None = None
    grid: float | None = None
    show: bool | None = None

    def record(self):
        return _obj((('y', self.y), ('grid', self.grid), ('show', self.show)))


@dataclass(frozen=True)
class Scene3DSpec:
    name: str
    value: str | int | float
    unit: str | None = None
    source: str | None = None

    def record(self):
        return _obj((('name', self.name), ('value', self.value), ('unit', self.unit), ('source', self.source)))


@dataclass(frozen=True)
class Scene3DTransformParams:
    translate: Sequence[float] | None = None
    rotate_deg: Sequence[float] | None = None
    scale: Sequence[float] | None = None

    def record(self):
        return _obj((
            ('translate', _nums(self.translate, 'translate')),
            ('rotate_deg', _nums(self.rotate_deg, 'rotate_deg')),
            ('scale', _nums(self.scale, 'scale'))))


def _xform(value):
    return _opt(value, Scene3DTransformParams, 'transform must be Scene3DTransformParams')


def _paint(material, transform, glow, segments):
    return (
        ('material', material),
        ('transform', None if transform is None else transform.record()),
        ('glow', glow),
        ('segments', segments))


@dataclass(frozen=True)
class Scene3DBox:
    min: Sequence[float]
    max: Sequence[float]
    material: str | None = None
    transform: Scene3DTransformParams | None = None
    glow: Glow | None = None
    segments: int | None = None

    def __post_init__(self):
        _xform(self.transform)

    def record(self):
        return _obj((('type', 'box'), ('min', _nums(self.min, 'min')), ('max', _nums(self.max, 'max')), *_paint(self.material, self.transform, self.glow, self.segments)))


@dataclass(frozen=True)
class Scene3DCylinder:
    radius: float
    z0: float
    z1: float
    center: Sequence[float] | None = None
    caps: bool | None = None
    material: str | None = None
    transform: Scene3DTransformParams | None = None
    glow: Glow | None = None
    segments: int | None = None

    def __post_init__(self):
        _xform(self.transform)

    def record(self):
        return _obj((
            ('type', 'cylinder'), ('radius', self.radius), ('z0', self.z0), ('z1', self.z1),
            ('center', _nums(self.center, 'center')), ('caps', self.caps),
            *_paint(self.material, self.transform, self.glow, self.segments)))


@dataclass(frozen=True)
class Scene3DTube:
    inner: float
    outer: float
    z0: float
    z1: float
    material: str | None = None
    transform: Scene3DTransformParams | None = None
    glow: Glow | None = None
    segments: int | None = None

    def __post_init__(self):
        _xform(self.transform)

    def record(self):
        return _obj((
            ('type', 'tube'), ('inner', self.inner), ('outer', self.outer), ('z0', self.z0), ('z1', self.z1),
            *_paint(self.material, self.transform, self.glow, self.segments)))


@dataclass(frozen=True)
class Scene3DRoundedBox:
    size: Sequence[float]
    radius: float
    center: Sequence[float] | None = None
    material: str | None = None
    transform: Scene3DTransformParams | None = None
    glow: Glow | None = None
    segments: int | None = None

    def __post_init__(self):
        _xform(self.transform)

    def record(self):
        return _obj((
            ('type', 'roundedBox'), ('size', _nums(self.size, 'size')), ('radius', self.radius),
            ('center', _nums(self.center, 'center')), *_paint(self.material, self.transform, self.glow, self.segments)))


@dataclass(frozen=True)
class Scene3DTorus:
    major: float
    minor: float
    z: float | None = None
    material: str | None = None
    transform: Scene3DTransformParams | None = None
    glow: Glow | None = None
    segments: int | None = None

    def __post_init__(self):
        _xform(self.transform)

    def record(self):
        return _obj((
            ('type', 'torus'), ('major', self.major), ('minor', self.minor), ('z', self.z),
            *_paint(self.material, self.transform, self.glow, self.segments)))


@dataclass(frozen=True)
class Scene3DExtrude:
    profile: Sequence[Sequence[float]]
    z0: float
    z1: float
    smooth_deg: float | None = None
    material: str | None = None
    transform: Scene3DTransformParams | None = None
    glow: Glow | None = None
    segments: int | None = None

    def __post_init__(self):
        _xform(self.transform)

    def record(self):
        return _obj((
            ('type', 'extrude'), ('profile', _pts(self.profile, 'profile')), ('z0', self.z0), ('z1', self.z1),
            ('smooth_deg', self.smooth_deg), *_paint(self.material, self.transform, self.glow, self.segments)))


@dataclass(frozen=True)
class Scene3DHullExtrude:
    circles: Sequence[Sequence[float]]
    z0: float
    z1: float
    material: str | None = None
    transform: Scene3DTransformParams | None = None
    glow: Glow | None = None
    segments: int | None = None

    def __post_init__(self):
        _xform(self.transform)

    def record(self):
        return _obj((
            ('type', 'hullExtrude'), ('circles', _pts(self.circles, 'circles')), ('z0', self.z0), ('z1', self.z1),
            *_paint(self.material, self.transform, self.glow, self.segments)))


@dataclass(frozen=True)
class Scene3DLathe:
    profile: Sequence[Sequence[float]]
    material: str | None = None
    transform: Scene3DTransformParams | None = None
    glow: Glow | None = None
    segments: int | None = None

    def __post_init__(self):
        _xform(self.transform)

    def record(self):
        return _obj((
            ('type', 'lathe'), ('profile', _pts(self.profile, 'profile')),
            *_paint(self.material, self.transform, self.glow, self.segments)))


@dataclass(frozen=True)
class Scene3DCrankThrow:
    pin_angle_deg: float
    throw: float
    pin_radius: float
    pin_length: float
    web_thickness: float
    web_radius: float
    counterweight_radius: float
    z: float
    counterweight_span_deg: float | None = None
    material: str | None = None
    transform: Scene3DTransformParams | None = None
    glow: Glow | None = None
    segments: int | None = None

    def __post_init__(self):
        _xform(self.transform)

    def record(self):
        return _obj((
            ('type', 'crankThrow'), ('pin_angle_deg', self.pin_angle_deg), ('throw', self.throw),
            ('pin_radius', self.pin_radius), ('pin_length', self.pin_length), ('web_thickness', self.web_thickness),
            ('web_radius', self.web_radius), ('counterweight_radius', self.counterweight_radius),
            ('counterweight_span_deg', self.counterweight_span_deg), ('z', self.z),
            *_paint(self.material, self.transform, self.glow, self.segments)))


@dataclass(frozen=True)
class Scene3DMeshGeometry:
    positions: Sequence[float]
    indices: Sequence[int]
    normals: Sequence[float] | None = None

    def record(self):
        return _obj((
            ('positions', _nums(self.positions, 'positions')),
            ('indices', _ints(self.indices, 'indices')),
            ('normals', None if self.normals is None else _nums(self.normals, 'normals'))))


@dataclass(frozen=True)
class Scene3DMesh:
    src: str
    format: MeshFormat
    bounds_min: Sequence[float]
    bounds_max: Sequence[float]
    geometry: Scene3DMeshGeometry | None = None
    material: str | None = None
    transform: Scene3DTransformParams | None = None
    glow: Glow | None = None
    segments: int | None = None

    def __post_init__(self):
        _xform(self.transform)
        if self.geometry is not None and not isinstance(self.geometry, Scene3DMeshGeometry):
            _fail('geometry must be Scene3DMeshGeometry')

    def record(self):
        return _obj((
            ('type', 'mesh'), ('src', self.src), ('format', self.format),
            ('bounds', {'min': _nums(self.bounds_min, 'bounds_min'), 'max': _nums(self.bounds_max, 'bounds_max')}),
            ('geometry', None if self.geometry is None else self.geometry.record()),
            *_paint(self.material, self.transform, self.glow, self.segments)))


GEOMETRY = (Scene3DBox, Scene3DCylinder, Scene3DTube, Scene3DRoundedBox, Scene3DTorus, Scene3DExtrude,
            Scene3DHullExtrude, Scene3DLathe, Scene3DCrankThrow, Scene3DMesh)


@dataclass(frozen=True)
class Scene3DDrillSection:
    view: str
    label: str | None = None
    note: str | None = None

    def record(self):
        return _obj((('kind', 'section2d'), ('view', self.view), ('label', self.label), ('note', self.note)))


@dataclass(frozen=True)
class Scene3DDrillExploded:
    assembly: str
    camera: str | None = None
    label: str | None = None
    note: str | None = None

    def record(self):
        return _obj((('kind', 'exploded'), ('assembly', self.assembly), ('camera', self.camera), ('label', self.label), ('note', self.note)))


@dataclass(frozen=True)
class Scene3DDrillFocus:
    camera: str | None = None
    label: str | None = None
    note: str | None = None

    def record(self):
        return _obj((('kind', 'focus'), ('camera', self.camera), ('label', self.label), ('note', self.note)))


DRILLS = (Scene3DDrillSection, Scene3DDrillExploded, Scene3DDrillFocus)


@dataclass(frozen=True)
class Scene3DFiring:
    order: Sequence[str]
    glow: bool | None = None

    def record(self):
        return _obj((('order', list(_seq(self.order, 'order'))), ('glow', self.glow)))


@dataclass(frozen=True)
class Scene3DRevolute:
    id: str
    parts: Sequence[str]
    origin: Sequence[float] | None = None
    ratio: float | None = None
    phase_deg: float | None = None
    direction: Direction | None = None

    def record(self):
        return _obj((
            ('type', 'revolute'), ('id', self.id), ('parts', list(_seq(self.parts, 'parts'))),
            ('origin', _nums(self.origin, 'origin')), ('ratio', self.ratio), ('phase_deg', self.phase_deg),
            ('direction', self.direction)))


@dataclass(frozen=True)
class Scene3DSliderCrank:
    id: str
    crank: str
    rod: str
    piston: str
    throw: float
    rod_length: float
    pin_phase_deg: float
    axis_deg: float
    z: float | None = None
    cylinder: str | None = None

    def record(self):
        return _obj((
            ('type', 'sliderCrank'), ('id', self.id), ('crank', self.crank), ('rod', self.rod), ('piston', self.piston),
            ('throw', self.throw), ('rod_length', self.rod_length), ('pin_phase_deg', self.pin_phase_deg),
            ('axis_deg', self.axis_deg), ('z', self.z), ('cylinder', self.cylinder)))


@dataclass(frozen=True)
class Scene3DFourBar:
    id: str
    ground: Sequence[Sequence[float]]
    crank_length: float
    coupler_length: float
    rocker_length: float
    crank: str
    coupler: str
    rocker: str
    phase_deg: float | None = None
    direction: Direction | None = None
    branch: Branch | None = None
    z: float | None = None

    def record(self):
        return _obj((
            ('type', 'fourBar'), ('id', self.id), ('ground', _pts(self.ground, 'ground')),
            ('crank_length', self.crank_length), ('coupler_length', self.coupler_length),
            ('rocker_length', self.rocker_length), ('crank', self.crank), ('coupler', self.coupler),
            ('rocker', self.rocker), ('phase_deg', self.phase_deg), ('direction', self.direction),
            ('branch', self.branch), ('z', self.z)))


JOINTS = (Scene3DRevolute, Scene3DSliderCrank, Scene3DFourBar)


@dataclass(frozen=True)
class Scene3DKinematics:
    joints: Sequence[Scene3DRevolute | Scene3DSliderCrank | Scene3DFourBar]
    rpm: float | None = None
    rate: float | None = None
    cycle_deg: Cycle | None = None
    playing: bool | None = None
    rpm_range: Sequence[float] | None = None
    firing: Scene3DFiring | None = None

    def __post_init__(self):
        _many(self.joints, JOINTS, 'joints must be Scene3DRevolute, Scene3DSliderCrank or Scene3DFourBar')
        _opt(self.firing, Scene3DFiring, 'firing must be Scene3DFiring')

    def record(self):
        joints = _many(self.joints, JOINTS, 'joints must be Scene3DRevolute, Scene3DSliderCrank or Scene3DFourBar')
        return _obj((
            ('rpm', self.rpm), ('rate', self.rate), ('cycle_deg', self.cycle_deg), ('playing', self.playing),
            ('rpm_range', _nums(self.rpm_range, 'rpm_range')),
            ('joints', [joint.record() for joint in joints]),
            ('firing', None if self.firing is None else self.firing.record())))


@dataclass(frozen=True)
class Scene3DFitAssembly:
    assembly: str

    def record(self):
        return {'assembly': self.assembly}


@dataclass(frozen=True)
class Scene3DFitParts:
    parts: Sequence[str]

    def record(self):
        return {'parts': list(_seq(self.parts, 'parts'))}


@dataclass(frozen=True)
class Scene3DCamera:
    az_deg: float | None = None
    el_deg: float | None = None
    fit: str | Scene3DFitAssembly | Scene3DFitParts | None = None
    zoom: float | None = None
    target: Sequence[float] | None = None
    distance: float | None = None

    def record(self):
        fit = self.fit
        if isinstance(fit, (Scene3DFitAssembly, Scene3DFitParts)):
            fit = fit.record()
        elif fit is not None and not isinstance(fit, str):
            _fail('fit must be "all", Scene3DFitAssembly or Scene3DFitParts')
        return _obj((
            ('az_deg', self.az_deg), ('el_deg', self.el_deg), ('fit', fit), ('zoom', self.zoom),
            ('target', _nums(self.target, 'target')), ('distance', self.distance)))


def _element(type, fields, node, follow, style):
    return _obj((('type', type), *fields, ('node', node), ('follow', follow), ('style', style)))


@dataclass(frozen=True)
class Scene3DPolygon:
    points: Sequence[Sequence[float]]
    node: str | None = None
    follow: str | None = None
    style: Style | None = None

    def record(self):
        return _element('polygon', (('points', _pts(self.points, 'points')),), self.node, self.follow, self.style)


@dataclass(frozen=True)
class Scene3DPath:
    subpaths: Sequence[Sequence[Sequence[float]]]
    node: str | None = None
    follow: str | None = None
    style: Style | None = None

    def record(self):
        return _element('path', (('subpaths', [_pts(path, 'subpaths') for path in _seq(self.subpaths, 'subpaths')]),), self.node, self.follow, self.style)


@dataclass(frozen=True)
class Scene3DCircle:
    center: Sequence[float]
    r: float
    node: str | None = None
    follow: str | None = None
    style: Style | None = None

    def record(self):
        return _element('circle', (('center', _nums(self.center, 'center')), ('r', self.r)), self.node, self.follow, self.style)


@dataclass(frozen=True)
class Scene3DLine:
    from_: Sequence[float]
    to: Sequence[float]
    node: str | None = None
    follow: str | None = None
    style: Style | None = None

    def record(self):
        return _element('line', (('from', _nums(self.from_, 'from')), ('to', _nums(self.to, 'to'))), self.node, self.follow, self.style)


@dataclass(frozen=True)
class Scene3DPolyline:
    points: Sequence[Sequence[float]]
    node: str | None = None
    follow: str | None = None
    style: Style | None = None

    def record(self):
        return _element('polyline', (('points', _pts(self.points, 'points')),), self.node, self.follow, self.style)


ELEMENTS = ()  # filled after Scene3DGroup so groups can nest


@dataclass(frozen=True)
class Scene3DGroup:
    children: Sequence[object]
    node: str | None = None
    follow: str | None = None
    style: Style | None = None

    def record(self):
        children = _many(self.children, ELEMENTS, 'children must be scene3d 2D elements')
        return _element('group', (('children', [child.record() for child in children]),), self.node, self.follow, self.style)


@dataclass(frozen=True)
class Scene3DDimension:
    from_: Sequence[float]
    to: Sequence[float]
    text: str
    text_at: Sequence[float] | None = None
    text_rotate_deg: float | None = None
    node: str | None = None
    follow: str | None = None
    style: Style | None = None

    def record(self):
        return _element('dimension', (
            ('from', _nums(self.from_, 'from')), ('to', _nums(self.to, 'to')), ('text', self.text),
            ('text_at', _nums(self.text_at, 'text_at')), ('text_rotate_deg', self.text_rotate_deg)),
            self.node, self.follow, self.style)


@dataclass(frozen=True)
class Scene3DArcDimension:
    center: Sequence[float]
    radius: float
    from_deg: float
    to_deg: float
    text: str
    text_at: Sequence[float] | None = None
    node: str | None = None
    follow: str | None = None
    style: Style | None = None

    def record(self):
        return _element('arcDimension', (
            ('center', _nums(self.center, 'center')), ('radius', self.radius), ('from_deg', self.from_deg),
            ('to_deg', self.to_deg), ('text', self.text), ('text_at', _nums(self.text_at, 'text_at'))),
            self.node, self.follow, self.style)


@dataclass(frozen=True)
class Scene3DText:
    at: Sequence[float]
    text: str
    size: float | None = None
    anchor: Anchor | None = None
    weight: Weight | None = None
    rotate_deg: float | None = None
    bind: Bind | None = None
    node: str | None = None
    follow: str | None = None
    style: Style | None = None

    def record(self):
        return _element('text', (
            ('at', _nums(self.at, 'at')), ('text', self.text), ('size', self.size), ('anchor', self.anchor),
            ('weight', self.weight), ('rotate_deg', self.rotate_deg), ('bind', self.bind)),
            self.node, self.follow, self.style)


ELEMENTS = (Scene3DPolygon, Scene3DPath, Scene3DCircle, Scene3DLine, Scene3DPolyline, Scene3DGroup,
            Scene3DDimension, Scene3DArcDimension, Scene3DText)


@dataclass(frozen=True)
class Scene3DCallout:
    text: str
    anchor: Sequence[float]
    label: Sequence[float]
    side: Side | None = None
    nodes: Sequence[str] | None = None
    sub: str | None = None

    def record(self):
        nodes = None if self.nodes is None else list(_seq(self.nodes, 'nodes'))
        return _obj((
            ('text', self.text), ('sub', self.sub), ('anchor', _nums(self.anchor, 'anchor')),
            ('label', _nums(self.label, 'label')), ('side', self.side), ('nodes', nodes)))


@dataclass(frozen=True)
class Scene3DView2D:
    id: str
    title: str
    view_box: Sequence[float]
    elements: Sequence[object]
    subtitle: str | None = None
    camera: str | None = None
    callouts: Sequence[Scene3DCallout] | None = None
    title_block: Sequence[str] | None = None

    def __post_init__(self):
        _many(self.elements, ELEMENTS, 'elements must be scene3d 2D elements')
        _many(self.callouts, Scene3DCallout, 'callouts must be Scene3DCallout')

    def record(self):
        elements = _many(self.elements, ELEMENTS, 'elements must be scene3d 2D elements')
        callouts = _many(self.callouts, Scene3DCallout, 'callouts must be Scene3DCallout')
        return _obj((
            ('id', self.id), ('title', self.title), ('subtitle', self.subtitle), ('camera', self.camera),
            ('view_box', _nums(self.view_box, 'view_box')),
            ('elements', [element.record() for element in elements]),
            ('callouts', None if callouts is None else [callout.record() for callout in callouts]),
            ('title_block', None if self.title_block is None else list(_seq(self.title_block, 'title_block')))))


@dataclass(frozen=True)
class Scene3DCounterpart:
    part: str
    view: str
    nodes: Sequence[str]
    role: Role | None = None
    note: str | None = None

    def record(self):
        return _obj((
            ('part', self.part), ('view', self.view), ('nodes', list(_seq(self.nodes, 'nodes'))),
            ('role', self.role), ('note', self.note)))


@dataclass(frozen=True)
class Scene3DCounterpartMap:
    entries: Sequence[Scene3DCounterpart]

    def __post_init__(self):
        _many(self.entries, Scene3DCounterpart, 'entries must be Scene3DCounterpart')

    def record(self):
        entries = _many(self.entries, Scene3DCounterpart, 'entries must be Scene3DCounterpart')
        return {'version': 1, 'entries': [entry.record() for entry in entries]}


@dataclass(frozen=True)
class Scene3DPart:
    id: str
    label: str
    parent: str
    material: str
    geometry: Sequence[object]
    kind: str | None = None
    description: str | None = None
    specs: Sequence[Scene3DSpec] | None = None
    explode: Sequence[float] | None = None
    explode_label: str | None = None
    drill_down: Sequence[object] | None = None
    ghost: bool | None = None

    def __post_init__(self):
        _many(self.geometry, GEOMETRY, 'geometry must be a Scene3D primitive')
        _many(self.specs, Scene3DSpec, 'specs must be Scene3DSpec')
        _many(self.drill_down, DRILLS, 'drill_down must be a Scene3D drill')

    def record(self):
        geometry = _many(self.geometry, GEOMETRY, 'geometry must be a Scene3D primitive')
        specs = _many(self.specs, Scene3DSpec, 'specs must be Scene3DSpec')
        drills = _many(self.drill_down, DRILLS, 'drill_down must be a Scene3D drill')
        return _obj((
            ('id', self.id), ('label', self.label), ('kind', self.kind), ('parent', self.parent),
            ('material', self.material), ('ghost', self.ghost), ('description', self.description),
            ('specs', None if specs is None else [spec.record() for spec in specs]),
            ('geometry', [item.record() for item in geometry]),
            ('explode', _nums(self.explode, 'explode')), ('explode_label', self.explode_label),
            ('drill_down', None if drills is None else [drill.record() for drill in drills])))


def _mapping(value, kind, message):
    if not isinstance(value, Mapping) or isinstance(value, (str, bytes)) or not value:
        _fail(message)
    if not all(isinstance(key, str) and isinstance(item, kind) for key, item in value.items()):
        _fail(message)
    return value


def Scene3D(meta, materials, assemblies, parts, cameras, kinematics=None, views2d=None, counterpart_map=None, floor=None):
    """Build a plain DiagramEngineScene3D record. Optional fields left as None are omitted."""
    if not isinstance(meta, Scene3DMetaParams):
        _fail('meta must be Scene3DMetaParams')
    materials = _mapping(materials, Scene3DMaterialParams, 'materials must be a non-empty mapping of Scene3DMaterialParams')
    assemblies = _many(assemblies, Scene3DAssembly, 'assemblies must be a non-empty sequence of Scene3DAssembly')
    if not assemblies:
        _fail('assemblies must be a non-empty sequence of Scene3DAssembly')
    parts = _many(parts, Scene3DPart, 'parts must be a non-empty sequence of Scene3DPart')
    if not parts:
        _fail('parts must be a non-empty sequence of Scene3DPart')
    cameras = _mapping(cameras, Scene3DCamera, 'cameras must map names to Scene3DCamera and include home')
    if 'home' not in cameras:
        _fail('cameras must map names to Scene3DCamera and include home')
    _opt(kinematics, Scene3DKinematics, 'kinematics must be Scene3DKinematics')
    views = _many(views2d, Scene3DView2D, 'views2d must be a sequence of Scene3DView2D')
    _opt(counterpart_map, Scene3DCounterpartMap, 'counterpart_map must be Scene3DCounterpartMap')
    _opt(floor, Scene3DFloor, 'floor must be Scene3DFloor')
    return _obj((
        ('format', 'DiagramEngineScene3D'), ('version', 1), ('meta', meta.record()),
        ('materials', {key: value.record() for key, value in materials.items()}),
        ('assemblies', [item.record() for item in assemblies]),
        ('parts', [item.record() for item in parts]),
        ('kinematics', None if kinematics is None else kinematics.record()),
        ('cameras', {key: value.record() for key, value in cameras.items()}),
        ('views2d', None if views is None else [item.record() for item in views]),
        ('counterpart_map', None if counterpart_map is None else counterpart_map.record()),
        ('floor', None if floor is None else floor.record())))


def _canonical_number(value):
    import math
    limit = 9007199254740991
    if isinstance(value, bool):
        return 'true' if value else 'false'
    if isinstance(value, int):
        if abs(value) <= limit:
            return str(value)
        value = float(value)
    if isinstance(value, float):
        if not math.isfinite(value):
            _fail('scene3d numbers must be finite')
        if value == 0.0:
            return '-0.0' if math.copysign(1.0, value) < 0 else '0'
        if abs(value) <= limit and value == math.trunc(value):
            return str(int(value))
        text = format(value, '.17g').strip()
        if abs(value) > limit and not any(mark in text for mark in '.eE'):
            text += '.0'
        return text
    _fail('scene3d numbers must be finite')


def _canonical_string(value):
    import json
    if any(ord(ch) < 32 or ord(ch) > 126 or ch in '"\\' for ch in value):
        return json.dumps(value, ensure_ascii=False, allow_nan=False)
    return '"' + value + '"'


def _canonical(value):
    if value is None:
        return 'null'
    if isinstance(value, (bool, int, float)):
        return _canonical_number(value)
    if isinstance(value, str):
        return _canonical_string(value)
    if isinstance(value, dict):
        return '{' + ','.join(_canonical_string(key) + ':' + _canonical(item) for key, item in value.items()) + '}'
    if isinstance(value, (list, tuple)):
        return '[' + ','.join(_canonical(item) for item in value) + ']'
    _fail('scene3d record must be plain JSON data')


def scene3d_canonical_json(value):
    """Canonical scene3d JSON, matching R .de_json for the same plain record."""
    return _canonical(value) + '\n'


def ValidateScene3D(scene, node='node', timeout=60):
    """Return {ok, errors, warnings}. An invalid scene is a result, not an exception."""
    from . import _kernel
    if not isinstance(scene, dict):
        return {'ok': False, 'errors': [{
            'severity': 'error', 'path': '', 'code': 'SCHEMA_TYPE',
            'message': 'expected a DiagramEngineScene3D record', 'fix': 'build the scene with Scene3D()'}],
            'warnings': []}
    return _kernel({'operation': 'validateScene3D', 'scene': scene}, node, timeout)


def _mesh_format(path, format):
    if format is None:
        format = {'.glb': 'glb', '.gltf': 'gltf', '.step': 'step', '.stp': 'step'}.get(Path(str(path)).suffix.lower())
    if format not in ('gltf', 'glb', 'step'):
        _fail('format is required')
    return format


def _mesh_file(path):
    try:
        return Path(path).read_bytes()
    except OSError as error:
        _fail('mesh file cannot be read: ' + str(error))


def _mesh_scale(scale):
    import math
    if isinstance(scale, bool) or not isinstance(scale, (int, float)) or not math.isfinite(scale) or scale == 0:
        _fail('scale must be a finite non-zero number')
    return scale


@dataclass(frozen=True)
class Scene3DMeshImport:
    """Result of ImportScene3DMesh. Not a scene constructor."""
    mesh: Scene3DMesh
    triangles: int
    unsupported: tuple
    source_unit: str | None
    unit_basis: str
    scale: float


def ImportScene3DMesh(path, format=None, scale=1, buffers=None, node='node', timeout=60):
    """Read a glTF 2.0, GLB, or tessellated STEP file into a Scene3DMesh.

    src on the mesh is the path string the caller passed. buffers maps a glTF
    buffer URI to bytes or a filesystem path. scale multiplies positions only.
    """
    from base64 import b64encode
    from . import _kernel
    if isinstance(path, Path):
        caller = str(path)
    elif isinstance(path, str) and path:
        caller = path
    else:
        _fail('path must name a mesh file')
    fmt = _mesh_format(caller, format)
    scale = _mesh_scale(scale)
    request = {
        'operation': 'importScene3DMesh',
        'format': fmt,
        'bytes_base64': b64encode(_mesh_file(caller)).decode('ascii'),
        'scale': scale,
        'src': caller,
    }
    if buffers is not None:
        if isinstance(buffers, (str, bytes)) or not isinstance(buffers, Mapping):
            _fail('buffers must map a URI to bytes or a filesystem path')
        encoded = {}
        for uri, value in buffers.items():
            if not isinstance(uri, str) or not uri:
                _fail('buffers must map a URI to bytes or a filesystem path')
            if isinstance(value, str):
                raw = _mesh_file(value)
            elif isinstance(value, (bytes, bytearray)):
                raw = bytes(value)
            else:
                _fail('buffers must map a URI to bytes or a filesystem path')
            encoded[uri] = b64encode(raw).decode('ascii')
        request['buffers_base64'] = encoded
    result = _kernel(request, node, timeout)
    record = result['mesh']
    geometry = record['geometry']
    mesh = Scene3DMesh(
        record['src'], record['format'], record['bounds']['min'], record['bounds']['max'],
        Scene3DMeshGeometry(geometry['positions'], geometry['indices'], geometry.get('normals')))
    return Scene3DMeshImport(
        mesh, result['triangles'], tuple(result['unsupported']),
        result['source_unit'], result['unit_basis'], result['scale'])


SCENE3D_NAMES = (
    'Scene3D', 'Scene3DMetaParams', 'Scene3DMaterialParams', 'Scene3DAssembly', 'Scene3DFloor', 'Scene3DPart',
    'Scene3DSpec', 'Scene3DTransformParams', 'Scene3DBox', 'Scene3DCylinder', 'Scene3DTube', 'Scene3DRoundedBox',
    'Scene3DTorus', 'Scene3DExtrude', 'Scene3DHullExtrude', 'Scene3DLathe', 'Scene3DCrankThrow', 'Scene3DMesh',
    'Scene3DMeshGeometry',
    'Scene3DDrillSection', 'Scene3DDrillExploded', 'Scene3DDrillFocus', 'Scene3DKinematics', 'Scene3DFiring',
    'Scene3DRevolute', 'Scene3DSliderCrank', 'Scene3DFourBar', 'Scene3DCamera', 'Scene3DFitAssembly',
    'Scene3DFitParts', 'Scene3DView2D', 'Scene3DPolygon', 'Scene3DPath', 'Scene3DCircle', 'Scene3DLine',
    'Scene3DPolyline', 'Scene3DGroup', 'Scene3DDimension', 'Scene3DArcDimension', 'Scene3DText', 'Scene3DCallout',
    'Scene3DCounterpart', 'Scene3DCounterpartMap', 'ValidateScene3D', 'ImportScene3DMesh')
