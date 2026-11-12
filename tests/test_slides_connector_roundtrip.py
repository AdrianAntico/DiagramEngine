"""Hoisted AddToSlide connectors, and a rendered Impress round trip.

The geometry checks always run. The Impress checks need LibreOffice 24.2 and
25.2 under tests/slides_connector_impress.py. They skip when those programs
are absent. Headless conversion is not this test: docs/SLIDES.md records it
as an application limitation. LibreOffice is not Microsoft PowerPoint.
"""
import json
import math
import os
import re
import shutil
import subprocess
import tempfile
import time
import unittest
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from diagramengine import (
    AddToSlide, Diagram, Edge, EdgeParams, Export, LayoutParams, Node, NodeParams,
    Open, PptxFrameParams, SlideExportParams, SlideTargetParams,
)
from diagramengine.pptx import drawing
from diagramengine.slides import _hoist_connectors

P = 'http://schemas.openxmlformats.org/presentationml/2006/main'
A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
NS = {'p': P, 'a': A, 'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}
OUTWARD = {'0': (0.0, -1.0), '1': (-1.0, 0.0), '2': (0.0, 1.0), '3': (1.0, 0.0)}
GLUE_LIMIT = 12000
WORKER = Path(__file__).with_name('slides_connector_impress.py')


def _diagram():
    lane = Node('lane', 'Lane', NodeParams=NodeParams(x=20, y=20, width=760, height=420, shape='group'))
    source = Node('n1', 'Source', NodeParams=NodeParams(x=420, y=80, parent='lane'))
    middle = Node('n2', 'Middle', NodeParams=NodeParams(x=40, y=80, parent='lane'))
    lower = Node('n3', 'Lower', NodeParams=NodeParams(x=420, y=240, parent='lane'))
    outside = Node('out', 'Outside', NodeParams=NodeParams(x=40, y=520))
    edges = [
        Edge('back', 'n1', 'n2', 'back', EdgeParams=EdgeParams(routing='curve')),
        Edge('fwd', 'n2', 'n3', 'forward', EdgeParams=EdgeParams(routing='curve')),
        Edge('cross', 'n3', 'out', 'cross', EdgeParams=EdgeParams(routing='curve')),
    ]
    return Diagram(
        [lane, source, middle, lower, outside], edges,
        LayoutParams=LayoutParams(direction='LR'), id='flow', title='Nested flow')


def _deck(path, slides=3):
    from pptx import Presentation
    presentation = Presentation()
    presentation.slide_width = 18288000
    presentation.slide_height = 13716000
    blank = presentation.slide_layouts[6]
    for _ in range(slides):
        presentation.slides.add_slide(blank)
    presentation.save(path)


def _frame():
    return PptxFrameParams(400000, 300000, 16000000, 12000000)


def _parents(root):
    return {child: parent for parent in root.iter() for child in parent}


def _slide_roots(path):
    with ZipFile(path) as package:
        names = [name for name in package.namelist() if re.fullmatch(r'ppt/slides/slide\d+\.xml', name)]
        names.sort(key=lambda name: int(re.search(r'(\d+)', Path(name).name).group(1)))
        return [(name, ET.fromstring(package.read(name))) for name in names]


def _named(root, suffix):
    parents = _parents(root)
    for element in root.findall('.//p:cNvPr', NS):
        if (element.get('name') or '').endswith(suffix):
            host = parents[element]
            return parents.get(host, host)
    return None


def _apply_group(x, y, group):
    transform = group.find('./p:grpSpPr/a:xfrm', NS)
    off = transform.find('a:off', NS)
    ext = transform.find('a:ext', NS)
    child_off = transform.find('a:chOff', NS)
    child_ext = transform.find('a:chExt', NS)
    off_x, off_y = int(off.get('x')), int(off.get('y'))
    ext_cx, ext_cy = int(ext.get('cx')), int(ext.get('cy'))
    child_off_x = int(child_off.get('x')) if child_off is not None else 0
    child_off_y = int(child_off.get('y')) if child_off is not None else 0
    child_cx = int(child_ext.get('cx')) if child_ext is not None and int(child_ext.get('cx') or 0) else ext_cx
    child_cy = int(child_ext.get('cy')) if child_ext is not None and int(child_ext.get('cy') or 0) else ext_cy
    span_x = ext_cx / child_cx if child_cx else 1.0
    span_y = ext_cy / child_cy if child_cy else 1.0
    return off_x + (x - child_off_x) * span_x, off_y + (y - child_off_y) * span_y


def _ancestor_groups(element, parents):
    groups = []
    node = parents.get(element)
    while node is not None:
        if node.tag == f'{{{P}}}grpSp':
            groups.append(node)
        node = parents.get(node)
    return groups


def _through_groups(x, y, groups):
    for group in groups:
        x, y = _apply_group(x, y, group)
    return x, y


def _adjustments(element):
    geometry = element.find('./p:spPr/a:prstGeom', NS)
    return geometry.get('prst'), [
        (guide.get('name'), guide.get('fmla'))
        for guide in geometry.findall('./a:avLst/a:gd', NS)
    ]


def _group_box(group):
    transform = group.find('./p:grpSpPr/a:xfrm', NS)
    off = transform.find('a:off', NS)
    ext = transform.find('a:ext', NS)
    return {'x': int(off.get('x')), 'y': int(off.get('y')), 'cx': int(ext.get('cx')), 'cy': int(ext.get('cy'))}


def _transform_attrs(element):
    transform = element.find('./p:spPr/a:xfrm', NS)
    ext = transform.find('a:ext', NS)
    off = transform.find('a:off', NS)
    return {
        'x': int(off.get('x')),
        'y': int(off.get('y')),
        'cx': int(ext.get('cx')),
        'cy': int(ext.get('cy')),
        'rot': transform.get('rot'),
        'flipH': transform.get('flipH'),
        'flipV': transform.get('flipV'),
    }


def _connection(element):
    container = element.find('./p:nvCxnSpPr/p:cNvCxnSpPr', NS)
    if container is None:
        return None
    ends = {}
    for tag in ('stCxn', 'endCxn'):
        item = container.find(f'a:{tag}', NS)
        ends[tag] = None if item is None else {'id': item.get('id'), 'idx': item.get('idx')}
    described = element.find('./p:nvCxnSpPr/p:cNvPr', NS)
    ends['id'] = described.get('id')
    ends['name'] = described.get('name')
    return ends


def _polygon(preset, adjustments, width, height):
    def guide(name, default=50000.0):
        return adjustments.get(name, default) / 100000.0

    if preset in ('line', 'straightConnector1'):
        return [(0.0, 0.0), (float(width), float(height))]
    family = preset[-1] if preset[-1:].isdigit() else ''
    if family == '2':
        return [(0.0, 0.0), (float(width), 0.0), (float(width), float(height))]
    if family == '3':
        bend = width * guide('adj1')
        return [(0.0, 0.0), (bend, 0.0), (bend, float(height)), (float(width), float(height))]
    if family == '4':
        bend_x = width * guide('adj1')
        bend_y = height * guide('adj2')
        return [(0.0, 0.0), (bend_x, 0.0), (bend_x, bend_y), (float(width), bend_y), (float(width), float(height))]
    if family == '5':
        bend_x = width * guide('adj1')
        bend_y = height * guide('adj2')
        bend_x2 = width * guide('adj3')
        return [
            (0.0, 0.0), (bend_x, 0.0), (bend_x, bend_y), (bend_x2, bend_y),
            (bend_x2, float(height)), (float(width), float(height)),
        ]
    raise AssertionError('unsupported preset ' + preset)


def _place(transform, polygon):
    off = transform.find('a:off', NS)
    ext = transform.find('a:ext', NS)
    origin_x, origin_y = int(off.get('x')), int(off.get('y'))
    width, height = int(ext.get('cx')), int(ext.get('cy'))
    center_x, center_y = origin_x + width / 2.0, origin_y + height / 2.0
    radians = int(transform.get('rot') or 0) / 60000.0 * math.pi / 180.0
    cosine, sine = math.cos(radians), math.sin(radians)
    placed = []
    for point_x, point_y in polygon:
        local_x, local_y = point_x - width / 2.0, point_y - height / 2.0
        if transform.get('flipH') == '1':
            local_x = -local_x
        if transform.get('flipV') == '1':
            local_y = -local_y
        # Positive DrawingML rotation is clockwise when y increases downward.
        placed.append((
            center_x + local_x * cosine - local_y * sine,
            center_y + local_x * sine + local_y * cosine,
        ))
    return placed


def _absolute_polygon(element, parents):
    transform = element.find('./p:spPr/a:xfrm', NS)
    preset, guides = _adjustments(element)
    values = {name: int(formula.split()[-1]) for name, formula in guides}
    width = int(transform.find('a:ext', NS).get('cx'))
    height = int(transform.find('a:ext', NS).get('cy'))
    placed = _place(transform, _polygon(preset, values, width, height))
    groups = _ancestor_groups(element, parents)
    return [_through_groups(point[0], point[1], groups) for point in placed]


def _site_point(element, index, parents):
    transform = element.find('./p:spPr/a:xfrm', NS)
    width = int(transform.find('a:ext', NS).get('cx'))
    height = int(transform.find('a:ext', NS).get('cy'))
    fractions = {'0': (0.5, 0.0), '1': (0.0, 0.5), '2': (0.5, 1.0), '3': (1.0, 0.5)}
    u, v = fractions[str(index)]
    local = _place(transform, [(u * width, v * height)])[0]
    return _through_groups(local[0], local[1], _ancestor_groups(element, parents))


def _direction_cosine(start, end, outward):
    dx, dy = end[0] - start[0], end[1] - start[1]
    length = math.hypot(dx, dy) or 1.0
    return (dx * outward[0] + dy * outward[1]) / length


def _shapes_by_id(root):
    parents = _parents(root)
    found = {}
    for element in root.iter():
        if element.tag == f'{{{P}}}sp':
            described = element.find('./p:nvSpPr/p:cNvPr', NS)
        elif element.tag == f'{{{P}}}cxnSp':
            described = element.find('./p:nvCxnSpPr/p:cNvPr', NS)
        else:
            continue
        if described is not None:
            found[described.get('id')] = element
    return found, parents


def _installations():
    found = []
    for version, env_name, directory in (
        ('24.2', 'DIAGRAMENGINE_SOFFICE_242', '/opt/libreoffice24.2/program/soffice'),
        ('25.2', 'DIAGRAMENGINE_SOFFICE_252', '/opt/libreoffice25.2/program/soffice'),
    ):
        candidate = os.environ.get(env_name) or directory
        path = Path(candidate)
        found.append((version, path if path.is_file() else None))
    return found


def _lo_python(soffice):
    program = soffice.parent
    for name in ('python', 'python.bin'):
        candidate = program / name
        if candidate.is_file() and os.access(candidate, os.X_OK):
            return candidate
    raise AssertionError('LibreOffice python is missing next to ' + str(soffice))


class HoistedConnectorGeometry(unittest.TestCase):
    def test_scaled_nested_offset_keeps_extent_and_attachment(self):
        fragment = '''
        <p:grpSp>
          <p:nvGrpSpPr><p:cNvPr id="1" name="outer"/></p:nvGrpSpPr>
          <p:grpSpPr><a:xfrm><a:off x="1000" y="2000"/><a:ext cx="400" cy="800"/>
            <a:chOff x="10" y="20"/><a:chExt cx="200" cy="200"/></a:xfrm></p:grpSpPr>
          <p:grpSp>
            <p:nvGrpSpPr><p:cNvPr id="2" name="inner"/></p:nvGrpSpPr>
            <p:grpSpPr><a:xfrm><a:off x="30" y="40"/><a:ext cx="200" cy="100"/>
              <a:chOff x="5" y="5"/><a:chExt cx="100" cy="50"/></a:xfrm></p:grpSpPr>
            <p:cxnSp>
              <p:nvCxnSpPr><p:cNvPr id="9" name="DiagramEngine:t:edge:s:a"/>
                <p:cNvCxnSpPr><a:stCxn id="3" idx="3"/><a:endCxn id="4" idx="1"/></p:cNvCxnSpPr>
              </p:nvCxnSpPr>
              <p:spPr><a:xfrm rot="5400000" flipH="1"><a:off x="15" y="25"/><a:ext cx="80" cy="40"/></a:xfrm>
                <a:prstGeom prst="curvedConnector5"><a:avLst><a:gd name="adj1" fmla="val -5556"/></a:avLst></a:prstGeom>
              </p:spPr>
            </p:cxnSp>
            <p:sp>
              <p:nvSpPr><p:cNvPr id="10" name="DiagramEngine:t:edge-label:s:a"/></p:nvSpPr>
              <p:spPr><a:xfrm flipV="1"><a:off x="8" y="9"/><a:ext cx="11" cy="12"/></a:xfrm></p:spPr>
            </p:sp>
            <p:sp>
              <p:nvSpPr><p:cNvPr id="11" name="DiagramEngine:t:node:s:keep"/></p:nvSpPr>
              <p:spPr><a:xfrm><a:off x="1" y="2"/><a:ext cx="3" cy="4"/></a:xfrm></p:spPr>
            </p:sp>
          </p:grpSp>
        </p:grpSp>'''
        group, hoisted = _hoist_connectors(fragment)
        self.assertEqual([element.tag for element in hoisted], [f'{{{P}}}cxnSp', f'{{{P}}}sp'])
        connector, label = hoisted
        self.assertEqual((_transform_attrs(connector)['x'], _transform_attrs(connector)['y']), (1080, 2240))
        self.assertEqual((_transform_attrs(label)['x'], _transform_attrs(label)['y']), (1052, 2112))
        self.assertEqual((_transform_attrs(connector)['cx'], _transform_attrs(connector)['cy']), (80, 40))
        self.assertEqual(_transform_attrs(connector)['rot'], '5400000')
        self.assertEqual(_transform_attrs(connector)['flipH'], '1')
        self.assertIsNone(_transform_attrs(connector)['flipV'])
        self.assertEqual(_adjustments(connector), ('curvedConnector5', [('adj1', 'val -5556')]))
        self.assertEqual(_connection(connector)['stCxn'], {'id': '3', 'idx': '3'})
        self.assertEqual(_connection(connector)['endCxn'], {'id': '4', 'idx': '1'})
        self.assertEqual(_connection(connector)['id'], '9')
        self.assertEqual((_transform_attrs(label)['cx'], _transform_attrs(label)['cy']), (11, 12))
        self.assertEqual(_transform_attrs(label)['flipV'], '1')
        self.assertEqual(label.find('./p:nvSpPr/p:cNvPr', NS).get('id'), '10')
        kept = group.find('.//p:cNvPr', NS)
        names = [element.get('name') for element in group.findall('.//p:cNvPr', NS)]
        self.assertIn('DiagramEngine:t:node:s:keep', names)
        self.assertNotIn('DiagramEngine:t:edge:s:a', names)
        self.assertIsNotNone(kept)

    def test_deck_matches_pre_hoist_geometry_and_manifest(self):
        diagram = _diagram()
        document = Open(diagram)
        frame = _frame()
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            legacy = folder / 'legacy.pptx'
            self.assertEqual(Export(diagram, legacy), str(legacy))
            legacy_manifest = json.loads(legacy.with_suffix('.slides.json').read_text(encoding='utf-8'))
            self.assertEqual(legacy_manifest['contract'], 'slides/1')
            self.assertNotIn('connectors_hoisted', legacy_manifest)
            self.assertTrue(all('parent' not in item for item in legacy_manifest['objects']))
            legacy_root = _slide_roots(legacy)[0][1]
            legacy_connector = _named(legacy_root, 'DE edge s:back')
            self.assertTrue(_ancestor_groups(legacy_connector, _parents(legacy_root)))

            deck = folder / 'deck.pptx'
            _deck(deck)
            manifests = []
            for index, title in ((0, False), (1, True), (2, False)):
                manifests.append(AddToSlide(
                    document, SlideTargetParams(str(deck), index), frame,
                    SlideExportParams(title=title, alt_text='Nested flow diagram')))
            slides = _slide_roots(deck)
            self.assertEqual(len(slides), 3)
            for manifest, (part, root) in zip(manifests, slides):
                self._assert_slide(document, frame, manifest, root)

    def _assert_slide(self, document, frame, manifest, root):
        self.assertEqual(manifest['contract'], 'slides/1.1')
        self.assertIs(manifest['connectors_hoisted'], True)
        parents = _parents(root)
        component = _named(root, ':component')
        self.assertEqual(component.tag, f'{{{P}}}grpSp')
        component_box = _group_box(component)
        self.assertEqual(manifest['placement'], {
            'left': component_box['x'], 'top': component_box['y'],
            'width': component_box['cx'], 'height': component_box['cy'],
        })
        tree = root.find('p:cSld/p:spTree', NS)
        child_tags = [child.tag for child in list(tree)]
        self.assertIn(f'{{{P}}}cxnSp', child_tags)
        component_at = list(tree).index(component)
        connectors = list(root.iter(f'{{{P}}}cxnSp'))
        labels = [
            element for element in root.iter(f'{{{P}}}sp')
            if ':edge-label:' in (element.find('./p:nvSpPr/p:cNvPr', NS).get('name') or '')
        ]
        self.assertGreaterEqual(len(connectors), 3)
        self.assertGreaterEqual(len(labels), 3)
        for element in connectors + labels:
            self.assertEqual(parents[element], tree)
            self.assertFalse(_ancestor_groups(element, parents))
            self.assertGreater(list(tree).index(element), component_at)
        order = {element.find('.//p:cNvPr', NS).get('name'): list(tree).index(element) for element in connectors + labels}
        for name, index in order.items():
            if ':edge-label:' not in name:
                continue
            key = name.split(':edge-label:', 1)[1]
            connector_name = name.replace(':edge-label:', ':edge:')
            self.assertIn(connector_name, order)
            self.assertLess(order[connector_name], index, key)

        built = drawing(document, scale=manifest['scale'], naming='contract', component_id=document['id'])
        body = ET.fromstring(
            f'<p:spTree xmlns:p="{P}" xmlns:a="{A}">{built["body"]}</p:spTree>')
        body_parents = _parents(body)
        body_by_name = {}
        for element in list(body.iter(f'{{{P}}}cxnSp')) + [
            element for element in body.iter(f'{{{P}}}sp')
            if ':edge-label:' in (element.find('./p:nvSpPr/p:cNvPr', NS).get('name') or '')
        ]:
            described = element.find('.//p:cNvPr', NS)
            body_by_name[described.get('name')] = element
        back = body_by_name['DiagramEngine:flow:edge:s:back']
        self.assertTrue(_ancestor_groups(back, body_parents))
        cross = body_by_name['DiagramEngine:flow:edge:s:cross']
        self.assertFalse(_ancestor_groups(cross, body_parents))
        self.assertEqual(_adjustments(back)[0], 'curvedConnector5')
        self.assertEqual(_adjustments(body_by_name['DiagramEngine:flow:edge:s:fwd'])[0], 'curvedConnector3')

        slide_ids = {
            element.get('name'): int(element.get('id'))
            for element in root.findall('.//p:cNvPr', NS)
        }
        body_ids = {
            element.get('name'): int(element.get('id'))
            for element in body.findall('.//p:cNvPr', NS)
        }
        delta = slide_ids['DiagramEngine:flow:node:s:n1'] - body_ids['DiagramEngine:flow:node:s:n1']
        for name, ident in body_ids.items():
            self.assertEqual(slide_ids[name], ident + delta, name)

        diagram = _named(root, ':diagram')
        for name, source in body_by_name.items():
            source_off = _transform_attrs(source)
            x, y = _through_groups(source_off['x'], source_off['y'], _ancestor_groups(source, body_parents))
            if diagram is not None:
                x, y = _apply_group(x, y, diagram)
            x, y = _apply_group(x, y, component)
            written_element = _element_by_name(root, name)
            written = _transform_attrs(written_element)
            self.assertLessEqual(abs(written['x'] - x), 1, name)
            self.assertLessEqual(abs(written['y'] - y), 1, name)
            self.assertEqual(written['cx'], source_off['cx'], name)
            self.assertEqual(written['cy'], source_off['cy'], name)
            self.assertEqual(written['rot'], source_off['rot'], name)
            self.assertEqual(written['flipH'], source_off['flipH'], name)
            self.assertEqual(written['flipV'], source_off['flipV'], name)
            if source.tag == f'{{{P}}}cxnSp':
                self.assertEqual(_adjustments(source), _adjustments(written_element))
                source_ends = _connection(source)
                written_ends = _connection(written_element)
                self.assertEqual(int(written_ends['id']), int(source_ends['id']) + delta)
                for tag in ('stCxn', 'endCxn'):
                    self.assertEqual(written_ends[tag]['idx'], source_ends[tag]['idx'])
                    self.assertEqual(int(written_ends[tag]['id']), int(source_ends[tag]['id']) + delta)
                polygon = _absolute_polygon(written_element, parents)
                for point in polygon:
                    self.assertGreaterEqual(point[0], frame.left - 2, name)
                    self.assertGreaterEqual(point[1], frame.top - 2, name)
                    self.assertLessEqual(point[0], frame.left + frame.width + 2, name)
                    self.assertLessEqual(point[1], frame.top + frame.height + 2, name)
            else:
                self.assertGreaterEqual(written['x'], frame.left - 2, name)
                self.assertGreaterEqual(written['y'], frame.top - 2, name)
                self.assertLessEqual(written['x'] + written['cx'], frame.left + frame.width + 2, name)
                self.assertLessEqual(written['y'] + written['cy'], frame.top + frame.height + 2, name)

        for item in manifest['objects']:
            if item['kind'] == 'connector' or ':edge-label:' in item['name']:
                self.assertEqual(item['parent'], 'slide')
            else:
                self.assertNotIn('parent', item)

    def test_r_manifest_matches_python(self):
        if shutil.which('Rscript') is None:
            self.skipTest('R is not installed')
        diagram = _diagram()
        frame = _frame()
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            component = folder / 'component.json'
            from diagramengine import Save
            Save(diagram, component)
            python_deck = folder / 'python.pptx'
            r_deck = folder / 'r.pptx'
            _deck(python_deck, 1)
            _deck(r_deck, 1)
            python_manifest = AddToSlide(diagram, SlideTargetParams(str(python_deck), 0), frame, SlideExportParams(title=True))
            script = folder / 'parity.R'
            script.write_text(
                '.libPaths(c(Sys.getenv("DIAGRAMENGINE_R_LIBRARY", unset=""), .libPaths()))\n'
                'library(DiagramEngine)\n'
                'args <- commandArgs(trailingOnly=TRUE)\n'
                'frame <- jsonlite::fromJSON(args[[3]], simplifyVector=FALSE)\n'
                'manifest <- AddToSlide(Open(args[[1]]), SlideTargetParams(args[[2]], 0), '
                'do.call(PptxFrameParams, lapply(frame, function(value) if (is.character(value) && grepl("^[0-9]+$", value)) as.numeric(value) else value)), '
                'SlideExportParams(title=TRUE))\n'
                'parents <- lapply(manifest$objects, function(object) if (!is.null(object$parent)) list(name=object$name, parent=object$parent) else NULL)\n'
                'parents <- Filter(Negate(is.null), parents)\n'
                'cat(jsonlite::toJSON(list(contract=manifest$contract, connectors_hoisted=manifest$connectors_hoisted, '
                'placement=manifest$placement, parents=parents), auto_unbox=TRUE, null="null"))\n',
                encoding='utf-8')
            frame_json = json.dumps({'left': frame.left, 'top': frame.top, 'width': frame.width, 'height': frame.height})
            result = subprocess.run(
                ['Rscript', str(script), str(component), str(r_deck), frame_json],
                capture_output=True, text=True, timeout=180)
            self.assertEqual(result.returncode, 0, result.stderr)
            produced = json.loads(result.stdout)
            self.assertEqual(produced['contract'], python_manifest['contract'])
            self.assertEqual(produced['connectors_hoisted'], python_manifest['connectors_hoisted'])
            self.assertEqual(
                {(item['name'], item['parent']) for item in produced['parents']},
                {(item['name'], item['parent']) for item in python_manifest['objects'] if 'parent' in item})


def _element_by_name(root, name):
    parents = _parents(root)
    for element in root.findall('.//p:cNvPr', NS):
        if element.get('name') == name:
            return parents[parents[element]]
    raise AssertionError(name)


class RenderedImpressRoundTrip(unittest.TestCase):
    def test_rendered_window_keeps_preset_direction_and_glue(self):
        installs = _installations()
        if not any(path for _version, path in installs):
            self.skipTest('uno is unavailable: LibreOffice 24.2 and 25.2 soffice were not found')
        diagram = _diagram()
        frame = _frame()
        evidence = os.environ.get('DIAGRAMENGINE_SLIDES_EVIDENCE')
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            source = folder / 'source.pptx'
            _deck(source)
            document = Open(diagram)
            for index, title in ((0, False), (1, True), (2, False)):
                AddToSlide(document, SlideTargetParams(str(source), index), frame, SlideExportParams(title=title))
            original = _connector_snapshot(source)
            display = _xvfb()
            report = {'display': display[1], 'versions': []}
            try:
                for version, soffice in installs:
                    if soffice is None:
                        report['versions'].append({'version': version, 'skipped': 'soffice not found'})
                        continue
                    version_report = {'version': version, 'soffice': str(soffice), 'edits': {}}
                    for mode in ('move-node', 'move-group'):
                        edited = folder / f'{version}-{mode}.pptx'
                        measured = _rendered_edit(soffice, source, edited, mode, display[1], folder)
                        version_report['edits'][mode] = _score_edit(original, edited, measured)
                        version_report['product'] = _product_version(soffice)
                    report['versions'].append(version_report)
            finally:
                display[0].terminate()
                try:
                    display[0].wait(timeout=5)
                except subprocess.TimeoutExpired:
                    display[0].kill()
            if evidence:
                destination = Path(evidence)
                destination.mkdir(parents=True, exist_ok=True)
                (destination / 'connector-roundtrip.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
            for version_report in report['versions']:
                if version_report.get('skipped'):
                    continue
                for mode, scored in version_report['edits'].items():
                    for slide in scored['slides']:
                        for connector in slide['connectors']:
                            where = (version_report['product'], mode, slide['slide'], connector['name'])
                            self.assertLessEqual(connector['uno_glue_start'], GLUE_LIMIT, where)
                            self.assertLessEqual(connector['uno_glue_end'], GLUE_LIMIT, where)
                            self.assertTrue(connector['idx_unchanged'], where)
                            self.assertTrue(connector['endpoint_names_unchanged'], where)
                            if mode == 'move-node':
                                self.assertTrue(connector['preset_kept'], where)
                                self.assertGreater(connector['exit_cos'], 0.9, where)
                                self.assertGreater(connector['entry_cos'], 0.9, where)
                                self.assertLessEqual(connector['xml_glue_start'], GLUE_LIMIT, where)
                                self.assertLessEqual(connector['xml_glue_end'], GLUE_LIMIT, where)
def _xvfb():
    for number in range(80, 140):
        if Path(f'/tmp/.X{number}-lock').exists():
            continue
        process = subprocess.Popen(
            ['Xvfb', f':{number}', '-screen', '0', '1600x900x24', '-nolisten', 'tcp'],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        time.sleep(0.4)
        if process.poll() is None:
            return process, f':{number}'
    raise AssertionError('Xvfb did not start')


def _product_version(soffice):
    env = os.environ.copy()
    env['LD_LIBRARY_PATH'] = str(soffice.parent) + os.pathsep + env.get('LD_LIBRARY_PATH', '')
    result = subprocess.run([str(soffice), '--version'], capture_output=True, text=True, env=env, timeout=60)
    return (result.stdout or result.stderr).strip()


def _rendered_edit(soffice, source, edited, mode, display, folder):
    python = _lo_python(soffice)
    edit_report = folder / f'{edited.name}.edit.json'
    measure_report = folder / f'{edited.name}.measure.json'
    _run_worker(python, soffice, source, edited, edit_report, mode, display)
    produced = json.loads(edit_report.read_text(encoding='utf-8'))
    if not produced.get('ok'):
        raise AssertionError(produced)
    _run_worker(python, soffice, edited, edited, measure_report, 'measure', display)
    measured = json.loads(measure_report.read_text(encoding='utf-8'))
    if not measured.get('ok'):
        raise AssertionError(measured)
    return measured


def _run_worker(python, soffice, source, destination, report, mode, display):
    env = os.environ.copy()
    env['DISPLAY'] = display
    env['SAL_USE_VCLPLUGIN'] = 'gen'
    result = subprocess.run(
        [str(python), str(WORKER), '--soffice', str(soffice), '--src', str(source),
         '--dst', str(destination), '--report', str(report), '--mode', mode, '--display', display],
        capture_output=True, text=True, env=env, timeout=240)
    if result.returncode != 0:
        detail = result.stderr or result.stdout
        if report.is_file():
            detail += '\n' + report.read_text(encoding='utf-8')
        raise AssertionError(detail or 'LibreOffice worker failed')


def _connector_snapshot(path):
    snapshot = {}
    for part, root in _slide_roots(path):
        slide = int(re.search(r'(\d+)', Path(part).name).group(1))
        shapes, _parents_map = _shapes_by_id(root)
        rows = {}
        for connector in root.iter(f'{{{P}}}cxnSp'):
            described = _connection(connector)
            preset, guides = _adjustments(connector)
            ends = {}
            for tag in ('stCxn', 'endCxn'):
                ident = described[tag]['id']
                shape = shapes[ident]
                name_element = shape.find('.//p:cNvPr', NS)
                ends[tag] = {'idx': described[tag]['idx'], 'name': name_element.get('name'), 'id': ident}
            rows[described['name']] = {
                'preset': preset,
                'id': described['id'],
                'ends': ends,
            }
        snapshot[slide] = rows
    return snapshot


def _score_edit(original, edited, measured):
    uno = {}
    for row in measured['connectors']:
        uno[(row['slide'], row['name'])] = row
    slides = []
    for part, root in _slide_roots(edited):
        slide_number = int(re.search(r'(\d+)', Path(part).name).group(1))
        shapes, parents = _shapes_by_id(root)
        connectors = []
        for connector in root.iter(f'{{{P}}}cxnSp'):
            described = _connection(connector)
            before = original[slide_number][described['name']]
            preset, _guides = _adjustments(connector)
            polygon = _absolute_polygon(connector, parents)
            exit_cosine = _direction_cosine(polygon[0], polygon[1], OUTWARD[described['stCxn']['idx']])
            entry_cosine = -_direction_cosine(polygon[-2], polygon[-1], OUTWARD[described['endCxn']['idx']])
            glue = {}
            names = {}
            indices = {}
            ids_same = described['id'] == before['id']
            for tag, point in (('stCxn', polygon[0]), ('endCxn', polygon[-1])):
                ident = described[tag]['id']
                shape = shapes[ident]
                site = _site_point(shape, described[tag]['idx'], parents)
                glue[tag] = int(round(math.hypot(point[0] - site[0], point[1] - site[1])))
                names[tag] = shape.find('.//p:cNvPr', NS).get('name')
                indices[tag] = described[tag]['idx'] == before['ends'][tag]['idx']
                ids_same = ids_same and ident == before['ends'][tag]['id']
            opened = uno[(slide_number, described['name'])]
            connectors.append({
                'name': described['name'],
                'preset_before': before['preset'],
                'preset_after': preset,
                'preset_kept': preset == before['preset'],
                'exit_cos': exit_cosine,
                'entry_cos': entry_cosine,
                'xml_glue_start': glue['stCxn'],
                'xml_glue_end': glue['endCxn'],
                'uno_glue_start': opened['start_emu'],
                'uno_glue_end': opened['end_emu'],
                'idx_unchanged': indices['stCxn'] and indices['endCxn'],
                'endpoint_names_unchanged': names['stCxn'] == before['ends']['stCxn']['name'] and names['endCxn'] == before['ends']['endCxn']['name'],
                'numeric_ids_unchanged': ids_same,
                'start_shape': opened['start_shape'],
                'end_shape': opened['end_shape'],
            })
        slides.append({'slide': slide_number, 'connectors': connectors})
    return {'slides': slides}


if __name__ == '__main__':
    unittest.main()
