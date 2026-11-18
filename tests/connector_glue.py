"""Connector ends stay on the roundRect site named by stCxn/endCxn.

roundRect sites are 0 top, 1 left, 2 bottom, 3 right. A vertical port used to be
rotated so the preset path started on the target. Backward curves used a preset
whose tangent ran into the shape. LibreOffice is not Microsoft PowerPoint.
"""
import json, math, os, socket, subprocess, sys, tempfile, time, unittest
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from diagramengine import (
    AddToSlide, Diagram, Edge, EdgeParams, Export, LayoutParams, Node, NodeParams,
    Port, PptxFrameParams, SlideTargetParams,
)

P = 'http://schemas.openxmlformats.org/presentationml/2006/main'
A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
NS = {'p': P, 'a': A}
# Colinear ports use a 0.25px cross-axis floor so the detour adjust stays inside
# the DrawingML int32 range. That floor is 2382 EMU and is the written-geometry budget.
WRITTEN_TOLERANCE = 2500
# Impress glue sits about half a 1.5px border outside the geometric site.
UNO_TOLERANCE = 12000


def _stack(direction, routing):
    nodes = [Node(f'n{i}', NodeParams=NodeParams(x=80, y=40 + (i - 1) * 220)) for i in (1, 2, 3)]
    edges = [Edge(f'n{a}-n{b}', f'n{a}', f'n{b}', EdgeParams=EdgeParams(routing=routing)) for a, b in ((1, 2), (2, 3))]
    return Diagram(nodes, edges, LayoutParams=LayoutParams(direction=direction), id='glue')


def _mixed():
    nodes = [
        Node('n1', NodeParams=NodeParams(x=40, y=40), ports=[Port('out', side='right', direction='output')]),
        Node('n2', NodeParams=NodeParams(x=40, y=280), ports=[Port('in', side='left', direction='input'), Port('down', side='bottom', direction='output')]),
        Node('n3', NodeParams=NodeParams(x=320, y=280), ports=[Port('in', side='top', direction='input')]),
    ]
    edges = [
        Edge('n1-n2', 'n1', 'n2', EdgeParams=EdgeParams(routing='curve', source_port='out', target_port='in')),
        Edge('n2-n3', 'n2', 'n3', EdgeParams=EdgeParams(routing='orthogonal', source_port='down', target_port='in')),
    ]
    return Diagram(nodes, edges, id='glue')


def _site(box, index):
    x, y, w, h = box
    return {0: (x + w / 2, y), 1: (x, y + h / 2), 2: (x + w / 2, y + h), 3: (x + w, y + h / 2)}[int(index)]


def _walk(element, origin_x=0, origin_y=0, scale_x=1, scale_y=1, found=None):
    if found is None:
        found = {}
    for child in list(element):
        if child.tag == f'{{{P}}}grpSp':
            transform = child.find('p:grpSpPr/a:xfrm', NS)
            if transform is None or transform.find('a:off', NS) is None:
                _walk(child, origin_x, origin_y, scale_x, scale_y, found)
                continue
            off, ext = transform.find('a:off', NS), transform.find('a:ext', NS)
            child_off, child_ext = transform.find('a:chOff', NS), transform.find('a:chExt', NS)
            sx = int(ext.get('cx')) / int(child_ext.get('cx')) if int(child_ext.get('cx')) else 1
            sy = int(ext.get('cy')) / int(child_ext.get('cy')) if int(child_ext.get('cy')) else 1
            _walk(child,
                  origin_x + (int(off.get('x')) - int(child_off.get('x')) * sx) * scale_x,
                  origin_y + (int(off.get('y')) - int(child_off.get('y')) * sy) * scale_y,
                  scale_x * sx, scale_y * sy, found)
        elif child.tag in (f'{{{P}}}sp', f'{{{P}}}cxnSp'):
            name = child.find('.//p:cNvPr', NS)
            transform = child.find('.//a:xfrm', NS)
            if transform is None:
                continue
            off, ext = transform.find('a:off', NS), transform.find('a:ext', NS)
            box = (origin_x + int(off.get('x')) * scale_x, origin_y + int(off.get('y')) * scale_y,
                   int(ext.get('cx')) * scale_x, int(ext.get('cy')) * scale_y)
            found[name.get('id')] = {'name': name.get('name'), 'box': box, 'el': child}
    return found


def _corners(element, box):
    transform = element.find('.//a:xfrm', NS)
    off, ext = transform.find('a:off', NS), transform.find('a:ext', NS)
    ox, oy = int(off.get('x')), int(off.get('y'))
    cx, cy = int(ext.get('cx')), int(ext.get('cy'))
    flip_h, flip_v = transform.get('flipH') == '1', transform.get('flipV') == '1'
    rotation = int(transform.get('rot') or 0)

    def local(lx, ly):
        if flip_h:
            lx = cx - lx
        if flip_v:
            ly = cy - ly
        dx, dy = lx - cx / 2, ly - cy / 2
        radians = rotation / 60000 * math.pi / 180
        cosine, sine = math.cos(radians), math.sin(radians)
        # Office slide coordinates increase downward. Positive rotations go clockwise.
        px, py = ox + cx / 2 + dx * cosine - dy * sine, oy + cy / 2 + dx * sine + dy * cosine
        bx, by, bw, bh = box
        scale_x = bw / cx if cx else 1
        scale_y = bh / cy if cy else 1
        return bx + (px - ox) * scale_x, by + (py - oy) * scale_y

    return local(0, 0), local(cx, cy)


def endpoint_errors(package_xml):
    root = ET.fromstring(package_xml)
    found = _walk(root.find('p:cSld/p:spTree', NS))
    errors = []
    for item in found.values():
        element = item['el']
        if element.tag != f'{{{P}}}cxnSp':
            continue
        start, end = element.find('.//a:stCxn', NS), element.find('.//a:endCxn', NS)
        a, b = _corners(element, item['box'])
        start_site = _site(found[start.get('id')]['box'], start.get('idx'))
        end_site = _site(found[end.get('id')]['box'], end.get('idx'))
        errors.append({
            'name': item['name'],
            'preset': element.find('.//a:prstGeom', NS).get('prst'),
            'start_idx': start.get('idx'),
            'end_idx': end.get('idx'),
            'start': round(math.hypot(a[0] - start_site[0], a[1] - start_site[1])),
            'end': round(math.hypot(b[0] - end_site[0], b[1] - end_site[1])),
        })
    return errors


def _deck(path):
    from pptx import Presentation
    presentation = Presentation()
    presentation.slide_width = 12192000
    presentation.slide_height = 6858000
    presentation.slides.add_slide(presentation.slide_layouts[6])
    presentation.save(path)


class ConnectorGlue(unittest.TestCase):
    def test_written_endpoints_sit_on_documented_sites(self):
        layouts = {
            'lr-curve': _stack('LR', 'curve'),
            'lr-orthogonal': _stack('LR', 'orthogonal'),
            'tb-curve': _stack('TB', 'curve'),
            'tb-orthogonal': _stack('TB', 'orthogonal'),
            'mixed': _mixed(),
        }
        frame = PptxFrameParams(400000, 300000, 9000000, 6000000)
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            for name, diagram in layouts.items():
                exported = folder / f'{name}.pptx'
                self.assertEqual(Export(diagram, exported), str(exported))
                deck = folder / f'{name}-deck.pptx'
                _deck(deck)
                AddToSlide(diagram, SlideTargetParams(str(deck), 0), frame)
                for path in (exported, deck):
                    errors = endpoint_errors(ZipFile(path).read('ppt/slides/slide1.xml'))
                    self.assertTrue(errors, path)
                    for item in errors:
                        self.assertLessEqual(item['start'], WRITTEN_TOLERANCE, (name, path.name, item))
                        self.assertLessEqual(item['end'], WRITTEN_TOLERANCE, (name, path.name, item))

    def test_uno_move_keeps_endpoints_on_sites(self):
        if shutil_which('soffice') is None:
            self.skipTest('LibreOffice is not installed')
        report = _run_uno()
        self.assertTrue(report['moves'], report)
        for item in report['moves']:
            self.assertLessEqual(item['start'], UNO_TOLERANCE, item)
            self.assertLessEqual(item['end'], UNO_TOLERANCE, item)
        evidence = os.environ.get('DIAGRAMENGINE_SLIDES_EVIDENCE')
        if evidence:
            Path(evidence).mkdir(parents=True, exist_ok=True)
            (Path(evidence) / 'connector-glue.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')


def shutil_which(name):
    from shutil import which
    return which(name)


def _run_uno():
    try:
        import uno  # noqa: F401
        return _uno_measure()
    except ImportError:
        pass
    system = '/usr/bin/python3'
    root = str(Path(__file__).resolve().parents[1] / 'python')
    env = os.environ.copy()
    env['PYTHONPATH'] = root + os.pathsep + env.get('PYTHONPATH', '')
    probe = subprocess.run([system, '-c', 'import uno, diagramengine'], capture_output=True, text=True, env=env)
    if probe.returncode != 0:
        raise AssertionError('python3-uno cannot import diagramengine: ' + (probe.stderr or probe.stdout))
    result = subprocess.run([system, str(Path(__file__).resolve()), '--uno'], capture_output=True, text=True, env=env, timeout=180)
    if result.returncode != 0:
        raise AssertionError(result.stderr or result.stdout)
    return json.loads(result.stdout)


def _uno_measure():
    import uno
    from com.sun.star.awt import Point
    from com.sun.star.beans import PropertyValue

    layouts = [('lr-curve', _stack('LR', 'curve')), ('tb-orthogonal', _stack('TB', 'orthogonal')), ('mixed', _mixed())]
    folder = Path(tempfile.mkdtemp(prefix='glue-uno-'))
    jobs = []
    for name, diagram in layouts:
        path = folder / f'{name}.pptx'
        Export(diagram, path)
        jobs.append((name, path))
    with socket.socket() as probe:
        probe.bind(('127.0.0.1', 0))
        port = probe.getsockname()[1]
    profile = tempfile.mkdtemp(prefix='lo-glue-')
    process = subprocess.Popen(
        ['soffice', f'-env:UserInstallation=file://{profile}', '--headless', '--norestore',
         f'--accept=socket,host=127.0.0.1,port={port};urp;StarOffice.ComponentContext'],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    moves = []
    try:
        for _ in range(60):
            try:
                with socket.create_connection(('127.0.0.1', port), 0.4):
                    break
            except OSError:
                time.sleep(0.25)
        else:
            raise AssertionError('UNO socket did not open')
        context = uno.getComponentContext()
        resolver = context.ServiceManager.createInstanceWithContext('com.sun.star.bridge.UnoUrlResolver', context)
        remote = resolver.resolve(f'uno:socket,host=127.0.0.1,port={port};urp;StarOffice.ComponentContext')
        desktop = remote.ServiceManager.createInstanceWithContext('com.sun.star.frame.Desktop', remote)
        hidden = PropertyValue(); hidden.Name = 'Hidden'; hidden.Value = True
        export_filter = PropertyValue(); export_filter.Name = 'FilterName'; export_filter.Value = 'Impress MS PowerPoint 2007 XML'
        for name, path in jobs:
            root = ET.fromstring(ZipFile(path).read('ppt/slides/slide1.xml'))
            node_names = [item.get('name') for item in root.findall('.//p:cNvPr', NS) if item.get('name', '').startswith('DE node')]
            for node_name in node_names:
                document = desktop.loadComponentFromURL(uno.systemPathToFileUrl(str(path)), '_blank', 0, (hidden,))
                page = document.getDrawPages().getByIndex(0)
                node = next(shape for shape in _shapes(page) if shape.getName() == node_name)
                position = node.getPosition()
                node.setPosition(Point(position.X + 1600, position.Y - 700))
                saved = folder / f'{name}-{node_name.split()[-1]}.pptx'
                document.storeToURL(uno.systemPathToFileUrl(str(saved)), (export_filter,))
                document.close(True)
                reopened = desktop.loadComponentFromURL(uno.systemPathToFileUrl(str(saved)), '_blank', 0, (hidden,))
                for edge in _shapes(reopened.getDrawPages().getByIndex(0)):
                    try:
                        edge.getPropertyValue('EdgeKind')
                    except Exception:
                        continue
                    moves.append({'layout': name, 'moved': node_name, 'edge': edge.getName(), **_uno_distance(edge)})
                xml_errors = endpoint_errors(ZipFile(saved).read('ppt/slides/slide1.xml'))
                for item in xml_errors:
                    item.update({'layout': name, 'moved': node_name, 'kind': 'pptx-preset'})
                    moves.append(item)
                reopened.close(False)
    finally:
        process.terminate()
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill()
    return {'moves': [item for item in moves if 'start' in item and item.get('kind') != 'pptx-preset'], 'pptx_after_move': [item for item in moves if item.get('kind') == 'pptx-preset']}


def _shapes(container):
    found = []
    for index in range(container.getCount()):
        shape = container.getByIndex(index)
        found.append(shape)
        if hasattr(shape, 'getCount'):
            found.extend(_shapes(shape))
    return found


def _uno_distance(edge):
    # LibreOffice glue order is top, right, bottom, left. OOXML roundRect order is top, left, bottom, right.
    lo_to_oox = {0: 0, 1: 3, 2: 2, 3: 1}

    def point(shape, lo_index):
        position, size = shape.getPosition(), shape.getSize()
        return _site((position.X, position.Y, size.Width, size.Height), lo_to_oox[int(lo_index)])

    start = (edge.StartPosition.X, edge.StartPosition.Y)
    end = (edge.EndPosition.X, edge.EndPosition.Y)
    start_site = point(edge.StartShape, edge.StartGluePointIndex)
    end_site = point(edge.EndShape, edge.EndGluePointIndex)

    def emu(a, b):
        return round(math.hypot((a[0] - b[0]) * 360, (a[1] - b[1]) * 360))

    return {'start': emu(start, start_site), 'end': emu(end, end_site), 'kind': 'uno'}


if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == '--uno':
        json.dump(_uno_measure(), sys.stdout)
    else:
        unittest.main()
