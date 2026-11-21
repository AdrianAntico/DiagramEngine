"""Editable PowerPoint slides.

AddToSlide writes contract slides/1.1: connectors and their labels sit on the
slide, and the component manifest records connectors_hoisted. The qualified
Export package stays contract slides/1 and does not use this module's writer.

Importing this module does not import python-pptx. AddToSlide requires the
optional extra: pip install diagramengine[slides].
"""
from __future__ import annotations

from hashlib import sha256
from io import BytesIO
from pathlib import Path
from xml.etree import ElementTree as ET
from xml.sax.saxutils import escape
import argparse, json, math, os, re, subprocess, sys, tempfile

from .params import PptxFrameParams as FrameParams
from .params import SlideExportParams as ExportParams
from .params import SlideTargetParams as TargetParams
from .pptx import A, HEADER, P, R, _emu, _fill, _font, _json, _key, _nv, _text, drawing

_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
_NS = {'p': P, 'a': A, 'r': R}
_TITLE_EMU = 365760


def _fail(code, component, message):
    raise ValueError(f'{code}: {component}: {message}')


def _cid(document):
    return repr(document['id'])


def _require_pptx():
    try:
        import pptx
        import lxml.etree  # noqa: F401
    except ImportError as error:
        raise ValueError('SLIDES_UNAVAILABLE: install diagramengine[slides]') from error
    return pptx


def _engine_version():
    try:
        from importlib.metadata import version
        return version('diagramengine')
    except Exception:
        return '8.0.0'


def _pptx_version():
    try:
        from importlib.metadata import version
        return version('python-pptx')
    except Exception:
        return None


def _commit():
    forced = os.environ.get('DIAGRAMENGINE_COMMIT')
    if forced:
        return forced
    try:
        root = Path(__file__).resolve().parents[2]
        result = subprocess.run(['git', '-C', str(root), 'rev-parse', 'HEAD'], capture_output=True, text=True, timeout=2)
        if result.returncode == 0 and result.stdout.strip():
            return result.stdout.strip()
    except Exception:
        return None
    return None


def _document_sha(document):
    return sha256(_json(document).encode('utf-8')).hexdigest()


def _count_signed_zero(value):
    if isinstance(value, float) and value == 0 and math.copysign(1, value) < 0:
        return 1
    if isinstance(value, dict):
        return sum(_count_signed_zero(item) for item in value.values())
    if isinstance(value, list):
        return sum(_count_signed_zero(item) for item in value)
    return 0


def _kind_from_name(name, fallback):
    if name.endswith(':component') or name.endswith(':diagram'):
        return 'group'
    if name.endswith(':picture'):
        return 'picture'
    if name.endswith(':title'):
        return 'text'
    ordered = (
        (':edge-label:', 'text'), ('DE edge label ', 'text'),
        (':image-label:', 'text'), ('DE image label ', 'text'),
        (':node-label:', 'text'), ('DE BPMN label ', 'text'),
        (':node-content:', 'text'),
        (':edge:', 'connector'), ('DE edge ', 'connector'),
        (':image:', 'picture'), ('DE image ', 'picture'),
        (':node:', 'shape'), ('DE node ', 'shape'),
        (':group:', 'group'), ('DE group ', 'group'),
        (':divider:', 'shape'), ('DE compartment divider', 'shape'),
    )
    for token, kind in ordered:
        if token in name:
            return kind
    return fallback


def shape_records(fragment):
    """Inventory of cNvPr shapes in a spTree fragment. Stdlib XML only."""
    if not fragment:
        return []
    root = ET.fromstring(
        f'<p:spTree xmlns:p="{P}" xmlns:a="{A}" xmlns:r="{_REL}">{fragment}</p:spTree>')
    specs = {
        f'{{{P}}}sp': ('p:nvSpPr/p:cNvPr', 'shape'),
        f'{{{P}}}cxnSp': ('p:nvCxnSpPr/p:cNvPr', 'connector'),
        f'{{{P}}}pic': ('p:nvPicPr/p:cNvPr', 'picture'),
        f'{{{P}}}grpSp': ('p:nvGrpSpPr/p:cNvPr', 'group'),
    }
    records = []

    def add(element, path, fallback):
        nv = element.find(path, _NS)
        geom = element.find('p:spPr/a:prstGeom', _NS)
        name = nv.get('name') if nv is not None else ''
        records.append({
            'shape_id': int(nv.get('id')),
            'name': name,
            'kind': _kind_from_name(name, fallback),
            'pptx_type': geom.get('prst') if geom is not None else fallback,
            'editability': 'native',
            'fallback_reason': None,
        })

    def walk(parent):
        for child in list(parent):
            spec = specs.get(child.tag)
            if spec:
                add(child, *spec)
                if child.tag == f'{{{P}}}grpSp':
                    walk(child)
    walk(root)
    return records


def _editability(objects):
    kinds = {item['editability'] for item in objects}
    if not kinds or kinds == {'native'}:
        return 'native'
    if kinds == {'fallback-picture'}:
        return 'fallback-picture'
    return 'mixed'


def _not_represented(document, options, mapping):
    items = [
        'selection',
        'hover',
        'pan and zoom',
        'animation',
        'editor chrome',
        'tooltips and port glyphs',
        'SlideExportParams.values (ignored; DiagramEngine has no chart or table values)',
        'off-center ports on preset shapes other than rectangles may use midpoint sites',
    ]
    if options.caption:
        items.append('caption (diagrams have no caption separate from the title)')
    if any(item.get('waypointGeometry') == 'companion-only' for item in mapping):
        items.append('manual waypoints outside the supported orthogonal presets and attached chains (kept in the native companion)')
    return items


def build_manifest(document, slide_index, frame, scale, objects, mapping, sidecar, placement, writer, python_pptx, options, contract='slides/1', connectors_hoisted=None):
    manifest = {
        'contract': contract,
        'engine': 'DiagramEngine',
        'engine_version': _engine_version(),
        'engine_commit': _commit(),
        'executor': 'python',
        'python': f'{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}',
        'python_pptx': python_pptx,
        'writer': writer,
        'component_id': document['id'],
        'component_kind': 'Diagram',
        'slide_index': slide_index,
        'frame': frame,
        'placement': placement,
        'scale': scale,
        'objects': objects,
        'editability': _editability(objects),
        'numeric': {
            'exact_values': 0,
            'signed_zero': _count_signed_zero(document),
            'missing': 0,
            'workbook_exact': True,
            'note': 'DiagramEngine writes geometry in EMU and embeds the native document. It has no chart cache or workbook. Signed zero in that document is kept in the custom XML text.',
        },
        'values': 'ignored',
        'not_represented': _not_represented(document, options, mapping),
        'sidecar': sidecar,
    }
    if connectors_hoisted is not None:
        manifest['connectors_hoisted'] = bool(connectors_hoisted)
    return manifest


def _write_manifest(path, manifest):
    target = Path(path).with_suffix('.slides.json')
    target.write_text(json.dumps(manifest, ensure_ascii=False, allow_nan=False, indent=2) + '\n', encoding='utf-8')
    return target


def write_legacy_manifest(document, path, built):
    """Sidecar for the qualified hand-written Export package. The pptx bytes stay unchanged."""
    width, height = int(_emu(built['width'])), int(_emu(built['height']))
    frame = {'left': 0, 'top': 0, 'width': width, 'height': height}
    options = ExportParams(title=False, caption=False)
    manifest = build_manifest(
        document, 0, frame, 1, shape_records(built['body']), built['mapping'],
        {'part': '/customXml/item1.xml', 'document_sha256': _document_sha(document)},
        frame, 'diagramengine-drawingml', None, options)
    _write_manifest(path, manifest)
    return manifest


def _bad_images(document):
    reasons = []
    pattern = re.compile(r'data:image/(png|jpeg);base64,[A-Za-z0-9+/]+=*')
    for node in document['nodes']:
        src = node['ImageParams']['src']
        if node['NodeParams']['shape'] == 'image' and src and not pattern.fullmatch(src):
            reasons.append('image ' + _key(node['id']) + ': inline PNG or JPEG is required')
    return reasons


def _fit(width_px, height_px, avail_w, avail_h, component):
    if avail_w < 1 or avail_h < 1:
        _fail('SLIDES_FRAME', component, 'no room remains inside the frame')
    scale = min(avail_w / (width_px * 9525), avail_h / (height_px * 9525))

    def extents(value):
        return round(width_px * value * 9525), round(height_px * value * 9525)

    width, height = extents(scale)
    if width < 1 or height < 1:
        _fail('SLIDES_FRAME', component, 'frame is too small for the diagram')
    for _ in range(40):
        if width <= avail_w and height <= avail_h:
            return scale, width, height
        scale *= 0.999
        width, height = extents(scale)
        if width < 1 or height < 1:
            _fail('SLIDES_FRAME', component, 'frame is too small for the diagram')
    _fail('SLIDES_FRAME', component, 'diagram does not fit the frame')


def _slide_index(slide):
    slides = list(slide.part.package.presentation_part.presentation.slides)
    for index, candidate in enumerate(slides):
        if candidate.part is slide.part:
            return index
    _fail('SLIDES_TARGET', '?', 'slide is not in its presentation')


def _slide_size(slide):
    presentation = slide.part.package.presentation_part.presentation
    return int(presentation.slide_width), int(presentation.slide_height)


def _max_shape_id(slide):
    found = [0]
    for element in slide.shapes._spTree.iter():
        if element.tag.endswith('}cNvPr') and element.get('id', '').isdigit():
            found.append(int(element.get('id')))
    return max(found)


def _is_edge_label(name):
    return ':edge-label:' in (name or '') or (name or '').startswith('DE edge label ')


def _nearest_emu(value):
    if value >= 0:
        return int(math.floor(value + 0.5))
    return -int(math.floor(-value + 0.5))


def _group_child_origin(group, origin_x, origin_y, scale_x, scale_y):
    """Map a group's child coordinates into the coordinate space of `origin`.

    Child point p becomes origin + (off + (p - chOff) * ext/chExt) * scale.
    Group rotation is not emitted by this writer and is not applied.
    """
    transform = group.find('p:grpSpPr/a:xfrm', _NS)
    if transform is None or transform.find('a:off', _NS) is None or transform.find('a:ext', _NS) is None:
        return origin_x, origin_y, scale_x, scale_y
    off = transform.find('a:off', _NS)
    ext = transform.find('a:ext', _NS)
    child_off = transform.find('a:chOff', _NS)
    child_ext = transform.find('a:chExt', _NS)
    off_x, off_y = int(off.get('x')), int(off.get('y'))
    ext_cx, ext_cy = int(ext.get('cx')), int(ext.get('cy'))
    child_off_x = int(child_off.get('x')) if child_off is not None else 0
    child_off_y = int(child_off.get('y')) if child_off is not None else 0
    child_cx = int(child_ext.get('cx')) if child_ext is not None and int(child_ext.get('cx') or 0) else ext_cx
    child_cy = int(child_ext.get('cy')) if child_ext is not None and int(child_ext.get('cy') or 0) else ext_cy
    span_x = ext_cx / child_cx if child_cx else 1.0
    span_y = ext_cy / child_cy if child_cy else 1.0
    return (
        origin_x + (off_x - child_off_x * span_x) * scale_x,
        origin_y + (off_y - child_off_y * span_y) * scale_y,
        scale_x * span_x,
        scale_y * span_y,
    )


def _hoist_target(element):
    if element.tag == f'{{{P}}}cxnSp':
        return True
    if element.tag != f'{{{P}}}sp':
        return False
    described = element.find('p:nvSpPr/p:cNvPr', _NS)
    return described is not None and _is_edge_label(described.get('name'))


def _rewrite_offset(element, origin_x, origin_y, scale_x, scale_y):
    """Write the slide offset. Extent, rotation and flips stay as authored."""
    transform = element.find('p:spPr/a:xfrm', _NS)
    if transform is None:
        return
    off = transform.find('a:off', _NS)
    if off is None:
        return
    off.set('x', str(_nearest_emu(origin_x + int(off.get('x')) * scale_x)))
    off.set('y', str(_nearest_emu(origin_y + int(off.get('y')) * scale_y)))


def _hoist_connectors(fragment):
    """Lift connectors and edge labels out of `fragment`'s groups.

    Returned offsets are absolute in the fragment root's parent space, which
    for a component group is the slide. Shape ids, names, extents, rotation,
    flips, presets, adjustments and stCxn/endCxn are not rewritten.
    """
    from lxml import etree
    wrapper = etree.fromstring(
        f'<p:spTree xmlns:a="{A}" xmlns:p="{P}" xmlns:r="{_REL}">{fragment}</p:spTree>')
    group = wrapper[0]
    hoisted = []

    def walk(element, origin_x, origin_y, scale_x, scale_y):
        for child in list(element):
            if child.tag == f'{{{P}}}grpSp':
                next_origin = _group_child_origin(child, origin_x, origin_y, scale_x, scale_y)
                walk(child, *next_origin)
            elif _hoist_target(child):
                _rewrite_offset(child, origin_x, origin_y, scale_x, scale_y)
                element.remove(child)
                hoisted.append(child)

    walk(group, *_group_child_origin(group, 0, 0, 1, 1))
    return group, hoisted


def _append_elements(slide, elements):
    tree = slide.shapes._spTree
    for element in elements:
        tree.append(element)


def _bind_media(slide, fragment, media):
    for rid, (name, data) in media.items():
        stream = BytesIO(data)
        stream.name = name
        _part, new_id = slide.part.get_or_add_image_part(stream)
        fragment = fragment.replace(f'r:embed="{rid}"', f'r:embed="{new_id}"')
    return fragment


def _add_custom_xml(slide, payload_xml):
    from pptx.opc.constants import CONTENT_TYPE as CT
    from pptx.opc.constants import RELATIONSHIP_TYPE as RT
    from pptx.opc.package import Part
    from pptx.opc.packuri import PackURI
    package = slide.part.package
    names = {str(part.partname) for part in package.iter_parts()}
    index = 1
    while f'/customXml/item{index}.xml' in names:
        index += 1
    partname = f'/customXml/item{index}.xml'
    part = Part(PackURI(partname), CT.XML, package, payload_xml.encode('utf-8'))
    package.presentation_part.relate_to(part, RT.CUSTOM_XML)
    return partname


def _atomic_save(presentation, path):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(prefix='.diagramengine-', suffix='.pptx', dir=str(path.parent))
    os.close(descriptor)
    try:
        presentation.save(temporary)
        os.replace(temporary, path)
    except Exception:
        try:
            os.unlink(temporary)
        except OSError:
            pass
        raise


def _group(shape_id, name, descr, off_x, off_y, ext_w, ext_h, ch_w, ch_h, inner):
    transform = (f'<a:xfrm><a:off x="{int(off_x)}" y="{int(off_y)}"/>'
                 f'<a:ext cx="{int(ext_w)}" cy="{int(ext_h)}"/>'
                 f'<a:chOff x="0" y="0"/><a:chExt cx="{int(ch_w)}" cy="{int(ch_h)}"/></a:xfrm>')
    return '<p:grpSp>' + _nv('grpSp', shape_id, name, descr) + '<p:grpSpPr>' + transform + '</p:grpSpPr>' + inner + '</p:grpSp>'


def _title_box(shape_id, name, descr, text, width, height, theme):
    body = _text(text, 18, theme['font'], theme['foreground'], True, False, 1)
    return ('<p:sp>' + _nv('sp', shape_id, name, descr) + '<p:spPr><a:xfrm><a:off x="0" y="0"/>'
            f'<a:ext cx="{int(width)}" cy="{int(height)}"/></a:xfrm>'
            '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>' + _fill(theme['background'])
            + '<a:ln><a:noFill/></a:ln></p:spPr>' + body + '</p:sp>')


def _payload_xml(document, mapping, scale, frame, contract='slides/1'):
    payload = {
        'document': document,
        'objects': mapping,
        'units': 'diagram pixels at 96dpi; 9525 EMU/pixel',
        'limitations': 'PowerPoint edits are not imported; native connector routing/font metrics may differ; edge labels independent; waypoints in representable orthogonal routes use editable presets; other pins stay in the companion; non-rectangle port offsets may use native midpoint sites',
        'contract': contract,
        'scale': scale,
        'frame': frame,
    }
    return HEADER + '<diagramengine xmlns="https://diagramengine.local/pptx/v1">' + escape(_json(payload)) + '</diagramengine>'


def _translate_drawing_error(error, component):
    message = str(error)
    if 'XML-compatible' in message:
        _fail('SLIDES_TEXT_XML', component, 'PowerPoint labels must contain XML-compatible text')
    if 'inline PNG' in message or 'compartments exceed' in message or '56 inches' in message:
        _fail('SLIDES_UNSUPPORTED', component, message.replace('DIAGRAMENGINE: ', ''))
    raise error


def _checked_options(value, component):
    if value is None:
        return ExportParams()
    if not isinstance(value, ExportParams):
        _fail('SLIDES_UNSUPPORTED', component, 'use SlideExportParams(...)')
    return value


def _checked_frame(value, component):
    if not isinstance(value, FrameParams):
        _fail('SLIDES_FRAME', component, 'use PptxFrameParams(left, top, width, height)')
    return value


def _picture_bytes_ok(path, component):
    file = Path(path)
    if not file.is_file():
        _fail('SLIDES_PICTURE_REQUIRED', component, 'picture PNG is missing')
    header = file.read_bytes()[:8]
    if header != b'\x89PNG\r\n\x1a\n':
        _fail('SLIDES_PICTURE_REQUIRED', component, 'picture must be a PNG produced by DiagramEngine rendering')
    return file


def _place_picture(slide, document, frame, options, component):
    png = _picture_bytes_ok(options.picture, component)
    picture = slide.shapes.add_picture(str(png), frame.left, frame.top, frame.width, frame.height)
    element = picture._element.find('.//{http://schemas.openxmlformats.org/presentationml/2006/main}cNvPr')
    name = f'DiagramEngine:{document["id"]}:picture'
    alt = options.alt_text if options.alt_text is not None else document['title']
    element.set('name', name)
    element.set('descr', alt)
    reason = '; '.join(_bad_images(document)) or 'no faithful native mapping'
    return [{
        'shape_id': int(element.get('id')),
        'name': name,
        'kind': 'picture',
        'pptx_type': 'picture',
        'editability': 'fallback-picture',
        'fallback_reason': reason,
    }]


def _compose(slide, document, frame, options, component):
    try:
        probe = drawing(document, enforce_limit=False, stop_before_shapes=True)
    except ValueError as error:
        _translate_drawing_error(error, component)
    reasons = _bad_images(document)
    if reasons:
        if options.fallback == 'refuse':
            _fail('SLIDES_UNSUPPORTED', component, '; '.join(reasons))
        if not options.picture:
            _fail('SLIDES_PICTURE_REQUIRED', component, '; '.join(reasons))
        objects = _place_picture(slide, document, frame, options, component)
        return objects, [], 1, {'left': frame.left, 'top': frame.top, 'width': frame.width, 'height': frame.height}, True
    title_h = _TITLE_EMU if options.title else 0
    if options.title and frame.height <= title_h + 9525:
        _fail('SLIDES_UNSUPPORTED', component, 'frame is too short for a diagram title')
    avail_h = frame.height - title_h
    scale, ext_w, ext_h = _fit(probe['width'], probe['height'], frame.width, avail_h, component)
    max_id = _max_shape_id(slide)
    component_shape = max_id + 1
    cursor = component_shape + 1
    title_id = None
    if options.title:
        title_id = cursor
        cursor += 1
    nested_id = None
    if options.title:
        nested_id = cursor
        cursor += 1
    try:
        built = drawing(document, scale=scale, id_base=cursor - 1, naming='contract', component_id=document['id'])
    except ValueError as error:
        _translate_drawing_error(error, component)
    if not built['body']:
        return [], built['mapping'], scale, None, False
    body = _bind_media(slide, built['body'], built['media'])
    alt = options.alt_text if options.alt_text is not None else document['title']
    component_name = f'DiagramEngine:{document["id"]}:component'
    if options.title:
        theme = probe['theme']
        title = _title_box(title_id, f'DiagramEngine:{document["id"]}:title', alt, document['title'], frame.width, title_h, theme)
        nested_x = (frame.width - ext_w) // 2
        nested_y = title_h + (avail_h - ext_h) // 2
        nested = _group(nested_id, f'DiagramEngine:{document["id"]}:diagram', '', nested_x, nested_y, ext_w, ext_h, ext_w, ext_h, body)
        fragment = _group(component_shape, component_name, alt, frame.left, frame.top, frame.width, frame.height, frame.width, frame.height, title + nested)
        placement = {'left': frame.left, 'top': frame.top, 'width': frame.width, 'height': frame.height}
    else:
        off_x = frame.left + (frame.width - ext_w) // 2
        off_y = frame.top + (frame.height - ext_h) // 2
        fragment = _group(component_shape, component_name, alt, off_x, off_y, ext_w, ext_h, ext_w, ext_h, body)
        placement = {'left': off_x, 'top': off_y, 'width': ext_w, 'height': ext_h}
    records = shape_records(fragment)
    group, hoisted = _hoist_connectors(fragment)
    _append_elements(slide, [group, *hoisted])
    for item in records:
        if item['kind'] == 'connector' or _is_edge_label(item['name']):
            item['parent'] = 'slide'
    return records, built['mapping'], scale, placement, False


def _finish(slide, document, frame, options, component, slide_index):
    sw, sh = _slide_size(slide)
    if frame.left + frame.width > sw or frame.top + frame.height > sh:
        _fail('SLIDES_FRAME', component, f'frame extends outside the slide ({sw} by {sh} EMU)')
    objects, mapping, scale, placement, picture = _compose(slide, document, frame, options, component)
    part = None
    contract = 'slides/1' if picture else 'slides/1.1'
    if options.sidecar:
        part = _add_custom_xml(slide, _payload_xml(document, mapping, scale, frame.as_dict(), contract))
    frame_dict = frame.as_dict()
    manifest = build_manifest(
        document, slide_index, frame_dict, scale, objects, mapping,
        {'part': part, 'document_sha256': _document_sha(document)},
        placement, 'python-pptx', _pptx_version(), options,
        contract=contract, connectors_hoisted=None if picture else True)
    if picture:
        manifest['editability'] = 'fallback-picture'
    return manifest


def AddToSlide(component, slide, PptxFrameParams, SlideExportParams=None):
    """Write one diagram into an existing slide. Returns the slides/1.1 manifest.

    Connectors and edge labels are direct children of the slide, after the
    component group, with absolute offsets. Nodes, pictures, the title and
    container groups stay in the group. Moving the group moves those shapes
    and leaves the connectors where they were written. Impress glue puts the
    ends back on the nodes when the file is opened again.

    `slide` is a python-pptx Slide or a SlideTargetParams. The call does not add
    slides or change slide size, masters, layouts or other shapes.
    """
    from . import Open
    document = Open(component)
    component_id = _cid(document)
    frame = _checked_frame(PptxFrameParams, component_id)
    options = _checked_options(SlideExportParams, component_id)
    _require_pptx()
    if isinstance(slide, TargetParams):
        path = Path(slide.path)
        if not path.is_file():
            _fail('SLIDES_TARGET', component_id, 'presentation does not exist')
        pptx = _require_pptx()
        try:
            presentation = pptx.Presentation(str(path))
        except Exception as error:
            _fail('SLIDES_TARGET', component_id, 'presentation could not be opened')
        if slide.index >= len(presentation.slides):
            _fail('SLIDES_TARGET', component_id, f'slide index {slide.index} is outside the presentation')
        target = presentation.slides[slide.index]
        manifest = _finish(target, document, frame, options, component_id, slide.index)
        _atomic_save(presentation, path)
        return manifest
    if not hasattr(slide, 'shapes') or not hasattr(slide, 'part'):
        _fail('SLIDES_TARGET', component_id, 'slide must be a python-pptx Slide or SlideTargetParams')
    return _finish(slide, document, frame, options, component_id, _slide_index(slide))


def export_deck(document, path, frame=None, options=None):
    """One-slide deck sized to the diagram bounds, with the diagram in `frame`."""
    from . import Open
    document = Open(document)
    component_id = _cid(document)
    options = _checked_options(options, component_id)
    _require_pptx()
    try:
        probe = drawing(document, enforce_limit=False, stop_before_shapes=True)
    except ValueError as error:
        _translate_drawing_error(error, component_id)
    pptx = _require_pptx()
    presentation = pptx.Presentation()
    presentation.slide_width = int(_emu(probe['width']))
    presentation.slide_height = int(_emu(probe['height']))
    if frame is None:
        margin = 457200
        width, height = int(presentation.slide_width), int(presentation.slide_height)
        if width <= margin * 2 or height <= margin * 2:
            frame = FrameParams(0, 0, width, height)
        else:
            frame = FrameParams(margin, margin, width - 2 * margin, height - 2 * margin)
    else:
        frame = _checked_frame(frame, component_id)
    slide = presentation.slides.add_slide(presentation.slide_layouts[6])
    manifest = _finish(slide, document, frame, options, component_id, 0)
    _atomic_save(presentation, path)
    _write_manifest(path, manifest)
    return manifest


def _navigation_key(value):
    from . import _id

    try:
        _id(value)
    except ValueError:
        return None
    return _key(value)


def _publication_navigation(pages):
    """Resolve declared page and shape destinations for a native publication."""
    index = pages[0]['metadata'].get('publicationIndex')
    if (not isinstance(index, dict) or type(index.get('version')) not in (int, float)
            or index['version'] != 1):
        return None
    locations = {_navigation_key(page['id']): i for i, page in enumerate(pages)}
    appendix = locations.get(_navigation_key(index.get('source')))
    if appendix is None or appendix == 0:
        return None
    contents = [{kind: {_key(record['id']) for record in page[kind]}
                 for kind in ('nodes', 'edges')} for page in pages]
    for kind in ('nodes', 'edges'):
        entries = index.get(kind)
        seen = set()
        if not isinstance(entries, list) or len(entries) != len(contents[appendix][kind]):
            return None
        for entry in entries:
            if not isinstance(entry, dict):
                return None
            identity = _navigation_key(entry.get('id'))
            page = locations.get(_navigation_key(entry.get('page')))
            if (identity in seen or identity not in contents[appendix][kind] or page is None
                    or identity not in contents[page][kind]):
                return None
            seen.add(identity)

    parents = {}
    links = {}
    for i, page in enumerate(pages):
        if i == appendix:
            continue
        view = page['metadata'].get('publication')
        role = view.get('kind') if isinstance(view, dict) else None
        if role not in ('overview', 'subsystem', 'detail', 'relationships') or (i == 0) != (role == 'overview'):
            return None
        parent = view.get('parent')
        parent_index = locations.get(_navigation_key(parent)) if i else None
        if (not i and ('parent' not in view or parent is not None)) or (i and parent_index in (None, appendix)):
            return None
        parents[i] = parent_index
        links[i] = {}
        entries = view.get('links')
        if not isinstance(entries, list):
            return None
        for entry in entries:
            if not isinstance(entry, dict):
                return None
            identity = _navigation_key(entry.get('node'))
            destination = locations.get(_navigation_key(entry.get('page')))
            if (identity not in contents[i]['nodes'] or identity in links[i]
                    or destination is None or destination == i):
                return None
            if 'target' in entry and _navigation_key(entry['target']) not in contents[destination]['nodes']:
                return None
            links[i][identity] = destination

    rooted = {0}
    for i in parents:
        steps = set()
        while i not in rooted:
            if i in steps:
                return None
            steps.add(i)
            i = parents[i]
        rooted.update(steps)
    return appendix, parents, links


def _slide_navigation_control(slide, frame, theme, label, target, right):
    from pptx.dml.color import RGBColor
    from pptx.enum.text import PP_ALIGN
    from pptx.util import Pt

    width = min(frame.width // 2, int(_emu(192)))
    position = frame.left + (frame.width - width if right else 0)
    top = frame.top + frame.height
    shape = slide.shapes.add_textbox(position, top, width, _slide_size(slide)[1] - top)
    shape.name = f'DiagramEngine:publication:{label}'
    text_frame = shape.text_frame
    text_frame.margin_left = 0
    text_frame.margin_right = 0
    text_frame.margin_top = Pt(3)
    paragraph = text_frame.paragraphs[0]
    paragraph.alignment = PP_ALIGN.RIGHT if right else PP_ALIGN.LEFT
    run = paragraph.add_run()
    run.text = label
    run.font.name = _font(theme['font'])
    run.font.size = Pt(11)
    run.font.color.rgb = RGBColor.from_string(theme['foreground'][1:])
    run.font.underline = True
    shape.click_action.target_slide = target
    return {'shape_id': shape.shape_id, 'name': shape.name, 'kind': 'text',
            'pptx_type': 'publication-link', 'editability': 'native', 'fallback_reason': None}


def _link_document_slides(presentation, pages, themes, manifests, frame, navigation):
    from pptx.opc.constants import RELATIONSHIP_TYPE as RT
    from pptx.oxml import parse_xml

    if navigation is None:
        return
    appendix, parents, links = navigation
    for i, slide in enumerate(presentation.slides):
        if links.get(i):
            # Existing native groups and hoisted connectors are XML elements.
            # Bind slide actions on their existing shape records without rebuilding them.
            records = {element.get('name'): element
                       for element in slide.shapes._spTree.xpath('.//p:cNvPr')}
            prefix = f'DiagramEngine:{pages[i]["id"]}:'
            for identity, destination in links[i].items():
                rid = slide.part.relate_to(presentation.slides[destination].part, RT.SLIDE)
                for kind in ('node', 'image', 'image-label', 'node-label', 'node-content:header',
                             'node-content:details', 'node-content:footer'):
                    record = records.get(f'{prefix}{kind}:{identity}')
                    if record is not None:
                        record.insert(0, parse_xml(f'<a:hlinkClick xmlns:a="{A}" xmlns:r="{R}" '
                                                   f'r:id="{rid}" action="ppaction://hlinksldjump"/>'))
                        for run in record.getparent().getparent().xpath('./p:txBody//a:rPr'):
                            run.set('u', 'sng')
        controls = ([('Overview', 0, True)] if i == appendix else
                    [('Original graph', appendix, True)])
        if parents.get(i) is not None:
            controls.insert(0, ('Parent view', parents[i], False))
        for label, target, right in controls:
            manifests[i]['objects'].append(_slide_navigation_control(
                slide, frame, themes[i], label, presentation.slides[target], right))
        manifests[i]['editability'] = _editability(manifests[i]['objects'])


def export_document_deck(document, path):
    """Fit each page onto one editable widescreen slide in document order."""
    from pptx.opc.package import Part
    from pptx.opc.packuri import PackURI
    from pptx.oxml import parse_xml

    presentation = _require_pptx().Presentation()
    presentation.slide_width = 12192000
    presentation.slide_height = 6858000
    margin = 365760
    frame = FrameParams(margin, margin, presentation.slide_width - 2 * margin,
                        presentation.slide_height - 2 * margin)
    options = ExportParams(title=True, sidecar=False)
    manifests = []
    themes = []
    pages = document['pages']
    for index, page in enumerate(pages):
        slide = presentation.slides.add_slide(presentation.slide_layouts[6])
        theme = drawing(page, enforce_limit=False, stop_before_shapes=True)['theme']
        themes.append(theme)
        background = parse_xml(f'<p:bg xmlns:p="{P}" xmlns:a="{A}"><p:bgPr>'
                               + _fill(theme['background']) + '<a:effectLst/></p:bgPr></p:bg>')
        slide._element.cSld.insert(0, background)
        slide._element.cSld.set('name', page['title'])
        manifests.append(_finish(slide, page, frame, options, _cid(page), index))
    _link_document_slides(presentation, pages, themes, manifests, frame, _publication_navigation(pages))

    # PowerPoint keeps the archive on SaveAs when it is registered as
    # presentation customer data with the associated custom XML properties.
    payload = {'document': document, 'slides': manifests}
    xml = HEADER + '<diagramengine xmlns="https://diagramengine.local/pptx/v1">' + escape(_json(payload)) + '</diagramengine>'
    name = _add_custom_xml(presentation.slides[0], xml)
    package = presentation.part.package
    relation = _REL + '/customXml'
    rid, archive = next((key, rel.target_part) for key, rel in presentation.part.rels.items()
                        if rel.reltype == relation and str(rel.target_part.partname) == name)
    template = json.loads(Path(__file__).with_name('assets').joinpath('pptx/template.json').read_text(encoding='utf8'))
    properties_name = '/customXml/itemProps1.xml'
    properties = Part(PackURI(properties_name),
                      'application/vnd.openxmlformats-officedocument.customXmlProperties+xml',
                      package, template[properties_name[1:]].encode('utf8'))
    archive.relate_to(properties, _REL + '/customXmlProps')
    custom = parse_xml(f'<p:custDataLst xmlns:p="{P}" xmlns:r="{R}"><p:custData r:id="{rid}"/></p:custDataLst>')
    presentation._element.insert_element_before(custom, 'p:extLst')
    _atomic_save(presentation, path)
    _write_manifest(path, payload)
    return payload


def _load_object(text, code):
    try:
        value = json.loads(text)
    except json.JSONDecodeError as error:
        raise ValueError(f'{code}: {error}') from error
    if type(value) is not dict:
        raise ValueError(f'{code}: JSON object required')
    return value


def _frame_from_json(text):
    data = _load_object(text, 'SLIDES_FRAME')
    for key in ('left', 'top', 'width', 'height'):
        value = data.get(key)
        if type(value) is float and value.is_integer():
            data[key] = int(value)
    return FrameParams(**data)


def _options_from_json(text):
    if not text:
        return ExportParams()
    data = _load_object(text, 'SLIDES_UNSUPPORTED')
    return ExportParams(**data)


def main(argv=None):
    parser = argparse.ArgumentParser(prog='python -m diagramengine.slides')
    commands = parser.add_subparsers(dest='command', required=True)
    add = commands.add_parser('add')
    add.add_argument('--component', required=True)
    add.add_argument('--target', required=True)
    add.add_argument('--index', type=int, required=True)
    add.add_argument('--frame', required=True)
    add.add_argument('--options', default=None)
    export = commands.add_parser('export')
    export.add_argument('--component', required=True)
    export.add_argument('--target', required=True)
    export.add_argument('--index', type=int, default=0)
    export.add_argument('--frame', default=None)
    export.add_argument('--options', default=None)
    analytical = commands.add_parser('analytical')
    analytical.add_argument('--component', required=True)
    analytical.add_argument('--target', required=True)
    analytical.add_argument('--representations', required=True)
    publication = commands.add_parser('publication')
    publication.add_argument('--component', required=True)
    publication.add_argument('--target', required=True)
    publication.add_argument('--inputs', required=True)
    args = parser.parse_args(argv)
    try:
        if args.command == 'analytical':
            from .analytical_slides import ExportCompositionSlides
            rows = json.loads(Path(args.representations).read_text(encoding="utf-8"))
            manifest = {"path": ExportCompositionSlides(args.component, args.target, rows)}
        elif args.command == 'publication':
            from .publication import PreparePublication
            inputs = json.loads(Path(args.inputs).read_text(encoding="utf-8"))
            manifest = PreparePublication(args.component, args.target, **inputs)
        elif args.command == 'add':
            manifest = AddToSlide(args.component, TargetParams(args.target, args.index), _frame_from_json(args.frame), _options_from_json(args.options))
        else:
            from . import Export
            frame = _frame_from_json(args.frame) if args.frame else None
            options = _options_from_json(args.options) if args.options else None
            if frame is None and options is None:
                Export(args.component, args.target, 'pptx')
                manifest = json.loads(Path(args.target).with_suffix('.slides.json').read_text(encoding='utf-8'))
            else:
                manifest = Export(args.component, args.target, 'pptx', PptxFrameParams=frame, SlideExportParams=options or ExportParams())
        json.dump(manifest, sys.stdout, ensure_ascii=False, allow_nan=False)
        sys.stdout.write('\n')
    except Exception as error:
        print(str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
