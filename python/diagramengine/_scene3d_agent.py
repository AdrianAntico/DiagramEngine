"""Scene3D values for the MCP adapter.

The adapter does not keep a scene. These helpers turn plain records into the
public constructors and back. Assembly parent stays null when it is null,
because that constructor writes the key. Mesh bounds are one object. The
drawing field from is the constructor argument from_.
"""
from .scene3d import (
    Scene3D, Scene3DArcDimension, Scene3DAssembly, Scene3DBox, Scene3DCallout, Scene3DCamera,
    Scene3DCircle, Scene3DCounterpart, Scene3DCounterpartMap, Scene3DCrankThrow, Scene3DCylinder,
    Scene3DDimension, Scene3DDrillExploded, Scene3DDrillFocus, Scene3DDrillSection, Scene3DExtrude,
    Scene3DFiring, Scene3DFitAssembly, Scene3DFitParts, Scene3DFloor, Scene3DFourBar, Scene3DGroup,
    Scene3DHullExtrude, Scene3DKinematics, Scene3DLathe, Scene3DLine, Scene3DMaterialParams,
    Scene3DMesh, Scene3DMeshGeometry, Scene3DMetaParams, Scene3DPart, Scene3DPath, Scene3DPolygon, Scene3DPolyline,
    Scene3DRevolute, Scene3DRoundedBox, Scene3DSliderCrank, Scene3DSpec, Scene3DText, Scene3DTorus,
    Scene3DTransformParams, Scene3DTube, Scene3DView2D)

_PAINT = ('material', 'transform', 'glow', 'segments')
_TAIL = ('node', 'follow', 'style')
_RENAME = {'from': 'from_'}
_GEOMETRY = {
    'box': (Scene3DBox, ('min', 'max'), ()),
    'cylinder': (Scene3DCylinder, ('radius', 'z0', 'z1'), ('center', 'caps')),
    'tube': (Scene3DTube, ('inner', 'outer', 'z0', 'z1'), ()),
    'roundedBox': (Scene3DRoundedBox, ('size', 'radius'), ('center',)),
    'torus': (Scene3DTorus, ('major', 'minor'), ('z',)),
    'extrude': (Scene3DExtrude, ('profile', 'z0', 'z1'), ('smooth_deg',)),
    'hullExtrude': (Scene3DHullExtrude, ('circles', 'z0', 'z1'), ()),
    'lathe': (Scene3DLathe, ('profile',), ()),
    'crankThrow': (Scene3DCrankThrow, (
        'pin_angle_deg', 'throw', 'pin_radius', 'pin_length', 'web_thickness', 'web_radius',
        'counterweight_radius', 'z'), ('counterweight_span_deg',)),
}
_ELEMENTS = {
    'polygon': (Scene3DPolygon, ('points',), ()),
    'path': (Scene3DPath, ('subpaths',), ()),
    'circle': (Scene3DCircle, ('center', 'r'), ()),
    'line': (Scene3DLine, ('from', 'to'), ()),
    'polyline': (Scene3DPolyline, ('points',), ()),
    'dimension': (Scene3DDimension, ('from', 'to', 'text'), ('text_at', 'text_rotate_deg')),
    'arcDimension': (Scene3DArcDimension, ('center', 'radius', 'from_deg', 'to_deg', 'text'), ('text_at',)),
    'text': (Scene3DText, ('at', 'text'), ('size', 'anchor', 'weight', 'rotate_deg', 'bind')),
}
_JOINTS = {
    'revolute': (Scene3DRevolute, ('id', 'parts'), ('origin', 'ratio', 'phase_deg', 'direction')),
    'sliderCrank': (Scene3DSliderCrank, (
        'id', 'crank', 'rod', 'piston', 'throw', 'rod_length', 'pin_phase_deg', 'axis_deg'), ('z', 'cylinder')),
    'fourBar': (Scene3DFourBar, (
        'id', 'ground', 'crank_length', 'coupler_length', 'rocker_length', 'crank', 'coupler', 'rocker'),
        ('phase_deg', 'direction', 'branch', 'z')),
}
_DRILLS = {
    'section2d': (Scene3DDrillSection, ('view',), ('label', 'note')),
    'exploded': (Scene3DDrillExploded, ('assembly',), ('camera', 'label', 'note')),
    'focus': (Scene3DDrillFocus, (), ('camera', 'label', 'note')),
}
_TOP = {'format', 'version', 'meta', 'materials', 'assemblies', 'parts', 'cameras', 'kinematics', 'views2d', 'counterpart_map', 'floor'}
_META = ('id', 'title', 'units', 'subtitle', 'theme', 'description', 'xray')


def _fail(message):
    raise ValueError('DIAGRAMENGINE: ' + message)


def _keys(record, allowed, where):
    extra = [key for key in record if key not in allowed]
    if extra:
        _fail(f'{where} has unsupported field {extra[0]}')


def _nulls(record, allow, where):
    for key, value in record.items():
        if value is None and key not in allow:
            _fail(f'{where}.{key} is null; constructors omit that field')


def _object(value, where):
    if not isinstance(value, dict):
        _fail(f'{where} must be an object')
    return value


def _items(value, where):
    if not isinstance(value, list):
        _fail(f'{where} must be a list')
    return value


def _need(record, key, where):
    if key not in record:
        _fail(f'{where} requires {key}')
    return record[key]


def _kwargs(record, required, optional, where, rename=None):
    rename = rename or {}
    values = {}
    for key in required:
        values[rename.get(key, key)] = _need(record, key, where)
    for key in optional:
        if key in record:
            values[rename.get(key, key)] = record[key]
    return values


def _transform(value, where):
    value = _object(value, where)
    _keys(value, {'translate', 'rotate_deg', 'scale'}, where)
    _nulls(value, (), where)
    return Scene3DTransformParams(**value)


def _paint(item, where):
    values = {}
    for key in ('material', 'glow', 'segments'):
        if key in item:
            values[key] = item[key]
    if 'transform' in item:
        values['transform'] = _transform(item['transform'], where + '.transform')
    return values


def _geometry(item, where='geometry'):
    item = _object(item, where)
    kind = item.get('type')
    if kind == 'mesh':
        _keys(item, {'type', 'src', 'format', 'bounds', 'geometry', *_PAINT}, where)
        _nulls(item, (), where)
        bounds = _object(_need(item, 'bounds', where), where + '.bounds')
        _keys(bounds, {'min', 'max'}, where + '.bounds')
        _nulls(bounds, (), where + '.bounds')
        geometry = None
        if 'geometry' in item:
            raw = _object(item['geometry'], where + '.geometry')
            _keys(raw, {'positions', 'indices', 'normals'}, where + '.geometry')
            _nulls(raw, (), where + '.geometry')
            geometry = Scene3DMeshGeometry(
                _need(raw, 'positions', where + '.geometry'),
                _need(raw, 'indices', where + '.geometry'),
                raw.get('normals'))
        return Scene3DMesh(
            _need(item, 'src', where), _need(item, 'format', where),
            _need(bounds, 'min', where + '.bounds'), _need(bounds, 'max', where + '.bounds'),
            geometry=geometry, **_paint(item, where))
    spec = _GEOMETRY.get(kind)
    if spec is None:
        _fail(f'{where} has unsupported type {kind!r}')
    constructor, required, optional = spec
    _keys(item, {'type', *required, *optional, *_PAINT}, where)
    _nulls(item, (), where)
    return constructor(**_kwargs(item, required, optional, where), **_paint(item, where))


def _element(item, where='element'):
    item = _object(item, where)
    kind = item.get('type')
    if kind == 'group':
        _keys(item, {'type', 'children', *_TAIL}, where)
        _nulls(item, (), where)
        children = [_element(child, where + '.children') for child in _items(_need(item, 'children', where), where + '.children')]
        return Scene3DGroup(children, **{key: item[key] for key in _TAIL if key in item})
    spec = _ELEMENTS.get(kind)
    if spec is None:
        _fail(f'{where} has unsupported type {kind!r}')
    constructor, required, optional = spec
    _keys(item, {'type', *required, *optional, *_TAIL}, where)
    _nulls(item, (), where)
    return constructor(**_kwargs(item, required, optional, where, _RENAME), **{key: item[key] for key in _TAIL if key in item})


def _drill(item, where='drill_down'):
    item = _object(item, where)
    kind = item.get('kind')
    spec = _DRILLS.get(kind)
    if spec is None:
        _fail(f'{where} has unsupported kind {kind!r}')
    constructor, required, optional = spec
    _keys(item, {'kind', *required, *optional}, where)
    _nulls(item, (), where)
    return constructor(**_kwargs(item, required, optional, where))


def _joint(item, where='joint'):
    item = _object(item, where)
    kind = item.get('type')
    spec = _JOINTS.get(kind)
    if spec is None:
        _fail(f'{where} has unsupported type {kind!r}')
    constructor, required, optional = spec
    _keys(item, {'type', *required, *optional}, where)
    _nulls(item, (), where)
    return constructor(**_kwargs(item, required, optional, where))


def _spec(item, where='spec'):
    item = _object(item, where)
    _keys(item, {'name', 'value', 'unit', 'source'}, where)
    _nulls(item, (), where)
    return Scene3DSpec(**_kwargs(item, ('name', 'value'), ('unit', 'source'), where))


def _callout(item, where='callout'):
    item = _object(item, where)
    _keys(item, {'text', 'sub', 'anchor', 'label', 'side', 'nodes'}, where)
    _nulls(item, (), where)
    return Scene3DCallout(**_kwargs(item, ('text', 'anchor', 'label'), ('sub', 'side', 'nodes'), where))


def _fit(value, where):
    if isinstance(value, str):
        return value
    value = _object(value, where)
    _nulls(value, (), where)
    if set(value) == {'assembly'}:
        return Scene3DFitAssembly(value['assembly'])
    if set(value) == {'parts'}:
        return Scene3DFitParts(value['parts'])
    _fail(f'{where} must be "all", an assembly, or a parts list')


def _meta(item, where='meta'):
    item = _object(item, where)
    _keys(item, _META, where)
    _nulls(item, (), where)
    if 'units' not in item:
        _fail(f'{where}.units is missing; the constructor would insert mm')
    return Scene3DMetaParams(**_kwargs(item, ('id', 'title', 'units'), ('subtitle', 'theme', 'description', 'xray'), where))


def _material(item, where='material'):
    item = _object(item, where)
    _keys(item, {'color', 'metal', 'gloss', 'spec'}, where)
    _nulls(item, (), where)
    return Scene3DMaterialParams(**_kwargs(item, ('color',), ('metal', 'gloss', 'spec'), where))


def _assembly(item, where='assembly'):
    item = _object(item, where)
    _keys(item, {'id', 'label', 'parent', 'expanded'}, where)
    _nulls(item, {'parent'}, where)
    values = _kwargs(item, ('id', 'label'), ('expanded',), where)
    values['parent'] = item.get('parent')
    return Scene3DAssembly(**values)


def _camera(item, where='camera'):
    item = _object(item, where)
    _keys(item, {'az_deg', 'el_deg', 'fit', 'zoom', 'target', 'distance'}, where)
    _nulls(item, (), where)
    values = {key: item[key] for key in ('az_deg', 'el_deg', 'zoom', 'target', 'distance') if key in item}
    if 'fit' in item:
        values['fit'] = _fit(item['fit'], where + '.fit')
    return Scene3DCamera(**values)


def _part(item, where='part'):
    item = _object(item, where)
    _keys(item, {'id', 'label', 'parent', 'material', 'geometry', 'kind', 'description', 'specs', 'explode', 'explode_label', 'drill_down', 'ghost'}, where)
    _nulls(item, (), where)
    values = _kwargs(item, ('id', 'label', 'parent', 'material'), ('kind', 'description', 'explode', 'explode_label', 'ghost'), where)
    values['geometry'] = [_geometry(row, where + '.geometry') for row in _items(_need(item, 'geometry', where), where + '.geometry')]
    if 'specs' in item:
        values['specs'] = [_spec(row, where + '.specs') for row in _items(item['specs'], where + '.specs')]
    if 'drill_down' in item:
        values['drill_down'] = [_drill(row, where + '.drill_down') for row in _items(item['drill_down'], where + '.drill_down')]
    return Scene3DPart(**values)


def _firing(item, where='firing'):
    item = _object(item, where)
    _keys(item, {'order', 'glow'}, where)
    _nulls(item, (), where)
    return Scene3DFiring(**_kwargs(item, ('order',), ('glow',), where))


def _kinematics(item, where='kinematics'):
    item = _object(item, where)
    _keys(item, {'rpm', 'rate', 'cycle_deg', 'playing', 'rpm_range', 'joints', 'firing'}, where)
    _nulls(item, (), where)
    values = _kwargs(item, ('joints',), ('rpm', 'rate', 'cycle_deg', 'playing', 'rpm_range'), where)
    values['joints'] = [_joint(row, where + '.joints') for row in _items(item['joints'], where + '.joints')]
    if 'firing' in item:
        values['firing'] = _firing(item['firing'], where + '.firing')
    return Scene3DKinematics(**values)


def _view(item, where='view'):
    item = _object(item, where)
    _keys(item, {'id', 'title', 'subtitle', 'camera', 'view_box', 'elements', 'callouts', 'title_block'}, where)
    _nulls(item, (), where)
    values = _kwargs(item, ('id', 'title', 'view_box'), ('subtitle', 'camera', 'title_block'), where)
    values['elements'] = [_element(row, where + '.elements') for row in _items(_need(item, 'elements', where), where + '.elements')]
    if 'callouts' in item:
        values['callouts'] = [_callout(row, where + '.callouts') for row in _items(item['callouts'], where + '.callouts')]
    return Scene3DView2D(**values)


def _counterparts(item, where='counterpart_map', require_version=False):
    item = _object(item, where)
    _keys(item, {'version', 'entries'}, where)
    _nulls(item, (), where)
    if 'version' not in item:
        if require_version:
            _fail(f'{where}.version is missing; the constructor would insert 1')
    elif item['version'] != 1:
        _fail(f'{where}.version must be 1')
    entries = [_object(row, where + '.entries') for row in _items(_need(item, 'entries', where), where + '.entries')]
    built = []
    for row in entries:
        _keys(row, {'part', 'view', 'nodes', 'role', 'note'}, where + '.entries')
        _nulls(row, (), where + '.entries')
        built.append(Scene3DCounterpart(**_kwargs(row, ('part', 'view', 'nodes'), ('role', 'note'), where + '.entries')))
    return Scene3DCounterpartMap(built)


def _floor(item, where='floor'):
    item = _object(item, where)
    _keys(item, {'y', 'grid', 'show'}, where)
    _nulls(item, (), where)
    return Scene3DFloor(**item)


def _named(value, where):
    value = _object(value, where)
    if not value or not all(isinstance(key, str) for key in value):
        _fail(f'{where} must be a non-empty object')
    return value


def _pointer(left, right, path='$'):
    if type(left) is not type(right):
        return path
    if isinstance(left, dict):
        if set(left) != set(right):
            return path + '/' + next(iter(set(left) ^ set(right)))
        for key in left:
            found = _pointer(left[key], right[key], path + '/' + key)
            if found:
                return found
        return None
    if isinstance(left, list):
        if len(left) != len(right):
            return path
        for index, (one, other) in enumerate(zip(left, right)):
            found = _pointer(one, other, path + '/' + str(index))
            if found:
                return found
        return None
    if left != right:
        return path
    return None


def scene3d_objects(scene):
    """Return Scene3D() arguments rebuilt from one plain record."""
    scene = _object(scene, 'scene')
    _keys(scene, _TOP, 'scene')
    if scene.get('format') != 'DiagramEngineScene3D' or scene.get('version') != 1:
        _fail('expected a DiagramEngineScene3D version 1 record')
    objects = {
        'meta': _meta(_need(scene, 'meta', 'scene')),
        'materials': {key: _material(value, 'materials.' + key) for key, value in _named(_need(scene, 'materials', 'scene'), 'materials').items()},
        'assemblies': [_assembly(item, 'assemblies') for item in _items(_need(scene, 'assemblies', 'scene'), 'assemblies')],
        'parts': [_part(item, 'parts') for item in _items(_need(scene, 'parts', 'scene'), 'parts')],
        'cameras': {key: _camera(value, 'cameras.' + key) for key, value in _named(_need(scene, 'cameras', 'scene'), 'cameras').items()},
        'kinematics': None if 'kinematics' not in scene else _kinematics(scene['kinematics']),
        'views2d': None if 'views2d' not in scene else [_view(item, 'views2d') for item in _items(scene['views2d'], 'views2d')],
        'counterpart_map': None if 'counterpart_map' not in scene else _counterparts(scene['counterpart_map'], require_version=True),
        'floor': None if 'floor' not in scene else _floor(scene['floor']),
    }
    return objects


def rebuild_scene3d(scene):
    """Rebuild one record. Refuse a record the constructors would drop or rewrite."""
    built = Scene3D(**scene3d_objects(scene))
    point = _pointer(scene, built)
    if point:
        _fail(f'public constructors cannot rebuild this scene3d record at {point}')
    return built


def create_scene3d(meta, materials, assemblies, parts, cameras, kinematics=None, views2d=None, counterpart_map=None, floor=None):
    """Call the public constructors from plain fragment records."""
    return Scene3D(
        _meta(meta),
        {key: _material(value, 'materials.' + key) for key, value in _named(materials, 'materials').items()},
        [_assembly(item, 'assemblies') for item in _items(assemblies, 'assemblies')],
        [_part(item, 'parts') for item in _items(parts, 'parts')],
        {key: _camera(value, 'cameras.' + key) for key, value in _named(cameras, 'cameras').items()},
        None if kinematics is None else _kinematics(kinematics),
        None if views2d is None else [_view(item, 'views2d') for item in _items(views2d, 'views2d')],
        None if counterpart_map is None else _counterparts(counterpart_map),
        None if floor is None else _floor(floor))


def _upsert_ids(items, records, remove, build, label):
    remove = list(remove or ())
    if len(remove) != len(set(remove)):
        _fail(f'duplicate scene3d {label} removal')
    have = [item.id for item in items]
    missing = [item for item in remove if item not in have]
    if missing:
        _fail(f'no scene3d {label} {missing[0]}')
    built = []
    seen = []
    for record in list(records or ()):
        obj = build(record)
        if obj.id in seen:
            _fail(f'duplicate scene3d {label} {obj.id}')
        seen.append(obj.id)
        built.append(obj)
    if set(seen) & set(remove):
        _fail(f'a scene3d edit cannot remove and replace the same {label}')
    kept = [item for item in items if item.id not in set(remove)]
    index = {item.id: pos for pos, item in enumerate(kept)}
    for obj in built:
        if obj.id in index:
            kept[index[obj.id]] = obj
        else:
            kept.append(obj)
    return kept


def _upsert_map(mapping, records, remove, build, label):
    remove = list(remove or ())
    if len(remove) != len(set(remove)):
        _fail(f'duplicate scene3d {label} removal')
    missing = [item for item in remove if item not in mapping]
    if missing:
        _fail(f'no scene3d {label} {missing[0]}')
    records = {} if records is None else _object(records, label)
    overlap = [key for key in records if key in remove]
    if overlap:
        _fail(f'a scene3d edit cannot remove and replace the same {label}')
    kept = {key: value for key, value in mapping.items() if key not in set(remove)}
    for key, record in records.items():
        if not isinstance(key, str) or not key:
            _fail(f'scene3d {label} name must be text')
        kept[key] = build(record, label + '.' + key)
    if not kept:
        _fail(f'scene3d {label} must stay non-empty')
    return kept


def edit_scene3d(scene, changes):
    """Apply plain fragment edits and return a new record from Scene3D()."""
    changes = {} if changes is None else _object(changes, 'scene3d edit')
    _keys(changes, {
        'meta', 'materials', 'remove_materials', 'assemblies', 'remove_assemblies', 'parts', 'remove_parts',
        'cameras', 'remove_cameras', 'kinematics', 'clear_kinematics', 'views2d', 'remove_views', 'floor',
        'clear_floor', 'counterpart_map', 'clear_counterpart_map'}, 'scene3d edit')
    loaded = scene3d_objects(scene)
    built = Scene3D(**loaded)
    point = _pointer(scene, built)
    if point:
        _fail(f'public constructors cannot rebuild this scene3d record at {point}')
    if 'meta' in changes:
        patch = _object(changes['meta'], 'scene3d meta')
        _keys(patch, _META, 'scene3d meta')
        values = {name: getattr(loaded['meta'], name) for name in _META}
        for key, value in patch.items():
            if key in ('id', 'title', 'units') and (value is None or value == ''):
                _fail(f'scene3d meta.{key} cannot be cleared')
            values[key] = value
        loaded['meta'] = Scene3DMetaParams(**values)
    loaded['materials'] = _upsert_map(loaded['materials'], changes.get('materials'), changes.get('remove_materials'), _material, 'material')
    loaded['assemblies'] = _upsert_ids(loaded['assemblies'], changes.get('assemblies'), changes.get('remove_assemblies'), _assembly, 'assembly')
    loaded['parts'] = _upsert_ids(loaded['parts'], changes.get('parts'), changes.get('remove_parts'), _part, 'part')
    loaded['cameras'] = _upsert_map(loaded['cameras'], changes.get('cameras'), changes.get('remove_cameras'), _camera, 'camera')
    if changes.get('clear_kinematics') and 'kinematics' in changes:
        _fail('scene3d edit cannot replace and clear kinematics')
    if changes.get('clear_floor') and 'floor' in changes:
        _fail('scene3d edit cannot replace and clear floor')
    if changes.get('clear_counterpart_map') and 'counterpart_map' in changes:
        _fail('scene3d edit cannot replace and clear counterpart_map')
    if changes.get('clear_kinematics'):
        loaded['kinematics'] = None
    elif 'kinematics' in changes:
        loaded['kinematics'] = _kinematics(changes['kinematics'])
    if changes.get('clear_floor'):
        loaded['floor'] = None
    elif 'floor' in changes:
        loaded['floor'] = _floor(changes['floor'])
    if changes.get('clear_counterpart_map'):
        loaded['counterpart_map'] = None
    elif 'counterpart_map' in changes:
        loaded['counterpart_map'] = _counterparts(changes['counterpart_map'])
    if 'views2d' in changes or 'remove_views' in changes:
        current = list(loaded['views2d'] or ())
        loaded['views2d'] = _upsert_ids(current, changes.get('views2d'), changes.get('remove_views'), _view, 'view')
    return Scene3D(**loaded)


def scene3d_tool_models():
    """Build the strict fragment models used by the MCP tools. Import stays local to the agent extra."""
    from typing import Annotated, Literal, Union
    from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictFloat, StrictInt, StrictStr, create_model
    from .scene3d import Anchor, Bind, Branch, Cycle, Direction, Glow, MeshFormat, Role, Side, Style, Theme, Units, Weight
    number = StrictFloat | StrictInt
    config = ConfigDict(extra='forbid', strict=True, populate_by_name=True)
    kinds = {
        'num': number, 'int': StrictInt, 'str': StrictStr, 'bool': StrictBool, 'color': StrictStr,
        'pt': list[number], 'pts': list[list[number]], 'rings': list[list[list[number]]],
        'nums': list[number], 'ints': list[StrictInt], 'strs': list[StrictStr], 'style': Style, 'glow': Glow,
        'meshfmt': MeshFormat, 'units': Units, 'theme': Theme, 'direction': Direction,
        'branch': Branch, 'cycle': Cycle, 'side': Side, 'anchor': Anchor, 'weight': Weight,
        'bind': Bind, 'role': Role,
    }

    def fields_of(spec):
        out = {}
        for name, kind, required in spec:
            annotation = kinds[kind]
            key = 'from_' if name == 'from' else name
            if name == 'from':
                out[key] = (annotation, Field(... if required else None, alias='from'))
            elif required:
                out[key] = (annotation, ...)
            else:
                out[key] = (annotation | None, None)
        return out

    def model(name, spec, **extra):
        return create_model(name, __config__=config, **fields_of(spec), **extra)

    bounds = model('Scene3DBoundsInput', (('min', 'pt', True), ('max', 'pt', True)))
    transform = model('Scene3DTransformInput', (('translate', 'pt', False), ('rotate_deg', 'pt', False), ('scale', 'pt', False)))
    paint = {
        'material': (StrictStr | None, None), 'transform': (transform | None, None),
        'glow': (Glow | None, None), 'segments': (StrictInt | None, None),
    }
    geometry_spec = {
        'box': (('min', 'pt', True), ('max', 'pt', True)),
        'cylinder': (('radius', 'num', True), ('z0', 'num', True), ('z1', 'num', True), ('center', 'pt', False), ('caps', 'bool', False)),
        'tube': (('inner', 'num', True), ('outer', 'num', True), ('z0', 'num', True), ('z1', 'num', True)),
        'roundedBox': (('size', 'pt', True), ('radius', 'num', True), ('center', 'pt', False)),
        'torus': (('major', 'num', True), ('minor', 'num', True), ('z', 'num', False)),
        'extrude': (('profile', 'pts', True), ('z0', 'num', True), ('z1', 'num', True), ('smooth_deg', 'num', False)),
        'hullExtrude': (('circles', 'pts', True), ('z0', 'num', True), ('z1', 'num', True)),
        'lathe': (('profile', 'pts', True),),
        'crankThrow': (
            ('pin_angle_deg', 'num', True), ('throw', 'num', True), ('pin_radius', 'num', True),
            ('pin_length', 'num', True), ('web_thickness', 'num', True), ('web_radius', 'num', True),
            ('counterweight_radius', 'num', True), ('z', 'num', True), ('counterweight_span_deg', 'num', False)),
    }
    geometries = []
    for kind, spec in geometry_spec.items():
        geometries.append(model('Scene3D' + kind[:1].upper() + kind[1:] + 'Input', spec, type=(Literal[kind], ...), **paint))
    mesh_geometry = model('Scene3DMeshGeometryInput', (('positions', 'nums', True), ('indices', 'ints', True), ('normals', 'nums', False)))
    geometries.append(model(
        'Scene3DMeshInput', (('src', 'str', True), ('format', 'meshfmt', True)),
        type=(Literal['mesh'], ...), bounds=(bounds, ...), geometry=(mesh_geometry | None, None), **paint))
    geometry = Annotated[Union[tuple(geometries)], Field(discriminator='type')]
    element_spec = {
        'polygon': (('points', 'pts', True),),
        'path': (('subpaths', 'rings', True),),
        'circle': (('center', 'pt', True), ('r', 'num', True)),
        'line': (('from', 'pt', True), ('to', 'pt', True)),
        'polyline': (('points', 'pts', True),),
        'dimension': (('from', 'pt', True), ('to', 'pt', True), ('text', 'str', True), ('text_at', 'pt', False), ('text_rotate_deg', 'num', False)),
        'arcDimension': (('center', 'pt', True), ('radius', 'num', True), ('from_deg', 'num', True), ('to_deg', 'num', True), ('text', 'str', True), ('text_at', 'pt', False)),
        'text': (('at', 'pt', True), ('text', 'str', True), ('size', 'num', False), ('anchor', 'anchor', False), ('weight', 'weight', False), ('rotate_deg', 'num', False), ('bind', 'bind', False)),
    }
    tail = {'node': (StrictStr | None, None), 'follow': (StrictStr | None, None), 'style': (Style | None, None)}
    elements = [model('Scene3D' + kind[:1].upper() + kind[1:] + 'Input', spec, type=(Literal[kind], ...), **tail) for kind, spec in element_spec.items()]

    class Scene3DGroupInput(BaseModel):
        model_config = config
        type: Literal['group']
        children: list
        node: StrictStr | None = None
        follow: StrictStr | None = None
        style: Style | None = None

    elements.append(Scene3DGroupInput)
    element = Annotated[Union[tuple(elements)], Field(discriminator='type')]
    Scene3DGroupInput.model_fields['children'].annotation = list[element]
    Scene3DGroupInput.model_rebuild(force=True)
    drills = [
        model('Scene3DDrillSectionInput', (('view', 'str', True), ('label', 'str', False), ('note', 'str', False)), kind=(Literal['section2d'], ...)),
        model('Scene3DDrillExplodedInput', (('assembly', 'str', True), ('camera', 'str', False), ('label', 'str', False), ('note', 'str', False)), kind=(Literal['exploded'], ...)),
        model('Scene3DDrillFocusInput', (('camera', 'str', False), ('label', 'str', False), ('note', 'str', False)), kind=(Literal['focus'], ...)),
    ]
    drill = Annotated[Union[tuple(drills)], Field(discriminator='kind')]
    joints = [
        model('Scene3DRevoluteInput', (('id', 'str', True), ('parts', 'strs', True), ('origin', 'pt', False), ('ratio', 'num', False), ('phase_deg', 'num', False), ('direction', 'direction', False)), type=(Literal['revolute'], ...)),
        model('Scene3DSliderCrankInput', (
            ('id', 'str', True), ('crank', 'str', True), ('rod', 'str', True), ('piston', 'str', True),
            ('throw', 'num', True), ('rod_length', 'num', True), ('pin_phase_deg', 'num', True), ('axis_deg', 'num', True),
            ('z', 'num', False), ('cylinder', 'str', False)), type=(Literal['sliderCrank'], ...)),
        model('Scene3DFourBarInput', (
            ('id', 'str', True), ('ground', 'pts', True), ('crank_length', 'num', True), ('coupler_length', 'num', True),
            ('rocker_length', 'num', True), ('crank', 'str', True), ('coupler', 'str', True), ('rocker', 'str', True),
            ('phase_deg', 'num', False), ('direction', 'direction', False), ('branch', 'branch', False), ('z', 'num', False)),
            type=(Literal['fourBar'], ...)),
    ]
    joint = Annotated[Union[tuple(joints)], Field(discriminator='type')]
    spec = model('Scene3DSpecInput', (('name', 'str', True), ('unit', 'str', False), ('source', 'str', False)), value=(StrictStr | number, ...))
    callout = model('Scene3DCalloutInput', (
        ('text', 'str', True), ('anchor', 'pt', True), ('label', 'pt', True), ('side', 'side', False),
        ('nodes', 'strs', False), ('sub', 'str', False)))
    view = model('Scene3DViewInput', (
        ('id', 'str', True), ('title', 'str', True), ('view_box', 'nums', True), ('subtitle', 'str', False),
        ('camera', 'str', False), ('title_block', 'strs', False)),
        elements=(list[element], ...), callouts=(list[callout] | None, None))
    firing = model('Scene3DFiringInput', (('order', 'strs', True), ('glow', 'bool', False)))
    kinematics = model('Scene3DKinematicsInput', (
        ('rpm', 'num', False), ('rate', 'num', False), ('cycle_deg', 'cycle', False), ('playing', 'bool', False),
        ('rpm_range', 'nums', False)), joints=(list[joint], ...), firing=(firing | None, None))
    entry = model('Scene3DCounterpartInput', (
        ('part', 'str', True), ('view', 'str', True), ('nodes', 'strs', True), ('role', 'role', False), ('note', 'str', False)))
    counterparts = model('Scene3DCounterpartMapInput', (), version=(Literal[1] | None, None), entries=(list[entry], ...))
    fit_assembly = model('Scene3DFitAssemblyInput', (('assembly', 'str', True),))
    fit_parts = model('Scene3DFitPartsInput', (('parts', 'strs', True),))
    return {
        'meta': model('Scene3DMetaInput', (
            ('id', 'str', True), ('title', 'str', True), ('subtitle', 'str', False), ('theme', 'theme', False),
            ('description', 'str', False), ('xray', 'bool', False)), units=(Units, 'mm')),
        'meta_patch': model('Scene3DMetaPatch', tuple((name, 'str' if name in ('id', 'title', 'subtitle', 'description') else 'units' if name == 'units' else 'theme' if name == 'theme' else 'bool', False) for name in _META)),
        'material': model('Scene3DMaterialInput', (('color', 'color', True), ('metal', 'num', False), ('gloss', 'num', False), ('spec', 'num', False))),
        'assembly': model('Scene3DAssemblyInput', (('id', 'str', True), ('label', 'str', True), ('parent', 'str', False), ('expanded', 'bool', False))),
        'part': model('Scene3DPartInput', (
            ('id', 'str', True), ('label', 'str', True), ('parent', 'str', True), ('material', 'str', True),
            ('kind', 'str', False), ('description', 'str', False), ('explode', 'pt', False), ('explode_label', 'str', False),
            ('ghost', 'bool', False)), geometry=(list[geometry], ...), specs=(list[spec] | None, None), drill_down=(list[drill] | None, None)),
        'camera': model('Scene3DCameraInput', (
            ('az_deg', 'num', False), ('el_deg', 'num', False), ('zoom', 'num', False), ('target', 'pt', False), ('distance', 'num', False)),
            fit=(Literal['all'] | fit_assembly | fit_parts | None, None)),
        'kinematics': kinematics,
        'view': view,
        'counterpart_map': counterparts,
        'floor': model('Scene3DFloorInput', (('y', 'num', False), ('grid', 'num', False), ('show', 'bool', False))),
    }
