"""slides/1 conformance for DiagramEngine. LibreOffice is not Microsoft PowerPoint."""
import json, os, shutil, socket, struct, subprocess, sys, tempfile, time, unittest, zlib
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from diagramengine import (
    AddToSlide, Diagram, Edge, EdgeParams, Export, ImageParams, Node, NodeParams,
    PptxFrameParams, SlideExportParams, SlideTargetParams,
)

P = 'http://schemas.openxmlformats.org/presentationml/2006/main'
A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
NS = {'p': P, 'a': A}
EVIDENCE = Path(os.environ.get('DIAGRAMENGINE_SLIDES_EVIDENCE', tempfile.mkdtemp(prefix='diagramengine-slides-')))
EVIDENCE.mkdir(parents=True, exist_ok=True)


def _png(path):
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
    raw = b'\x00\xff\x00\x00'
    path.write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 1, 1, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))


def _diagram():
    return Diagram(
        [Node(1, 'Numbered', NodeParams=NodeParams(x=40, y=40), metadata={'zero': -0.0, 'ulp': 1.0000000000000002}),
         Node('1', 'Text', NodeParams=NodeParams(x=320, y=40))],
        [Edge('e', 1, '1', 'declared', EdgeParams=EdgeParams(routing='orthogonal'))],
        id='flow', title='Typed flow')


def _deck(path):
    from pptx import Presentation
    presentation = Presentation()
    presentation.slide_width = 12192000
    presentation.slide_height = 6858000
    presentation.slides.add_slide(presentation.slide_layouts[6])
    presentation.save(path)


def _boxes(xml):
    root = ET.fromstring(xml)
    found = {}

    def walk(element, origin_x=0, origin_y=0, scale_x=1, scale_y=1):
        for child in list(element):
            if child.tag == f'{{{P}}}grpSp':
                transform = child.find('p:grpSpPr/a:xfrm', NS)
                off, ext = transform.find('a:off', NS), transform.find('a:ext', NS)
                child_off, child_ext = transform.find('a:chOff', NS), transform.find('a:chExt', NS)
                name = child.find('./p:nvGrpSpPr/p:cNvPr', NS)
                box = (origin_x + int(off.get('x')) * scale_x, origin_y + int(off.get('y')) * scale_y,
                       int(ext.get('cx')) * scale_x, int(ext.get('cy')) * scale_y)
                found[name.get('id')] = {'name': name.get('name'), 'box': box, 'tag': child.tag}
                sx = int(ext.get('cx')) / int(child_ext.get('cx')) if int(child_ext.get('cx')) else 1
                sy = int(ext.get('cy')) / int(child_ext.get('cy')) if int(child_ext.get('cy')) else 1
                walk(child,
                     origin_x + (int(off.get('x')) - int(child_off.get('x')) * sx) * scale_x,
                     origin_y + (int(off.get('y')) - int(child_off.get('y')) * sy) * scale_y,
                     scale_x * sx, scale_y * sy)
            elif child.tag in (f'{{{P}}}sp', f'{{{P}}}cxnSp', f'{{{P}}}pic'):
                name = child.find('.//p:cNvPr', NS)
                transform = child.find('.//a:xfrm', NS)
                if transform is None:
                    continue
                off, ext = transform.find('a:off', NS), transform.find('a:ext', NS)
                box = (origin_x + int(off.get('x')) * scale_x, origin_y + int(off.get('y')) * scale_y,
                       int(ext.get('cx')) * scale_x, int(ext.get('cy')) * scale_y)
                found[name.get('id')] = {'name': name.get('name'), 'box': box, 'tag': child.tag}
    walk(root.find('p:cSld/p:spTree', NS))
    return root, found


def _gap(shape, connector):
    sx, sy, sw, sh = shape
    cx, cy, cw, ch = connector
    dx = 0 if sx <= cx + cw and cx <= sx + sw else min(abs(cx + cw - sx), abs(sx + sw - cx))
    dy = 0 if sy <= cy + ch and cy <= sy + sh else min(abs(cy + ch - sy), abs(sy + sh - cy))
    return (dx * dx + dy * dy) ** 0.5


def _soffice(src, outdir, target):
    profile = Path(tempfile.mkdtemp(prefix='lo-profile-'))
    command = ['soffice', f'-env:UserInstallation={profile.as_uri()}', '--headless', '--norestore', '--convert-to', target, '--outdir', str(outdir), str(src)]
    result = subprocess.run(command, capture_output=True, text=True, timeout=180)
    if result.returncode:
        raise AssertionError(result.stderr or result.stdout)
    return profile


class SlideContract(unittest.TestCase):
    def test_parameters_reject_floats_bools_and_unknown_fields(self):
        for value in (1.0, True, None, -1):
            with self.assertRaises(ValueError) as caught:
                PptxFrameParams(value, 0, 10, 10)
            self.assertIn('SLIDES_FRAME', str(caught.exception))
        with self.assertRaises(ValueError) as caught:
            PptxFrameParams(0, 0, 10, 10, extra=1)
        self.assertIn('unknown field', str(caught.exception))
        with self.assertRaises(ValueError) as caught:
            SlideExportParams(fallback='bitmap')
        self.assertIn('SLIDES_UNSUPPORTED', str(caught.exception))

    def test_existing_export_does_not_require_python_pptx(self):
        code = r'''
import sys
class Block:
    def find_spec(self, name, path, target=None):
        if name == "pptx" or name.startswith("pptx."):
            raise ImportError("blocked")
        return None
sys.meta_path.insert(0, Block())
from diagramengine import Diagram, Export, AddToSlide, PptxFrameParams
from pathlib import Path
import tempfile
folder = tempfile.mkdtemp()
path = str(Path(folder) / "plain.pptx")
assert Export(Diagram(id="plain"), path) == path
try:
    AddToSlide(Diagram(id="plain"), None, PptxFrameParams(0, 0, 1000, 1000))
except ValueError as error:
    assert str(error).startswith("SLIDES_UNAVAILABLE"), error
else:
    raise SystemExit("slide api imported pptx")
print("ok")
'''
        result = subprocess.run([sys.executable, '-c', code], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
        self.assertIn('ok', result.stdout)

    def test_structure_typed_names_frame_and_signed_zero(self):
        diagram = _diagram()
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            legacy = folder / 'legacy.pptx'
            self.assertEqual(Export(diagram, legacy), str(legacy))
            manifest = json.loads(legacy.with_suffix('.slides.json').read_text(encoding='utf-8'))
            self.assertEqual(manifest['writer'], 'diagramengine-drawingml')
            self.assertEqual(manifest['contract'], 'slides/1')
            self.assertGreater(manifest['numeric']['signed_zero'], 0)
            with ZipFile(legacy) as package:
                payload = ET.fromstring(package.read('customXml/item1.xml')).text
                legacy_slide = ET.fromstring(package.read('ppt/slides/slide1.xml'))
                self.assertEqual(legacy_slide.find('.//a:highlight/a:srgbClr', NS).get('val'), 'FFFFFF')
            self.assertIn('-0.0', payload)
            deck = folder / 'deck.pptx'
            _deck(deck)
            before = ZipFile(deck).read('ppt/presentation.xml')
            frame = PptxFrameParams(600000, 500000, 6000000, 4000000)
            added = AddToSlide(diagram, SlideTargetParams(str(deck), 0), frame, SlideExportParams(title=False, caption=True, alt_text='Typed flow diagram'))
            (EVIDENCE / 'structure.json').write_text(json.dumps(added, indent=2) + '\n', encoding='utf-8')
            self.assertEqual(added['editability'], 'native')
            self.assertEqual(added['values'], 'ignored')
            self.assertIn('caption (diagrams have no caption separate from the title)', added['not_represented'])
            self.assertTrue(any('SlideExportParams.values' in item for item in added['not_represented']))
            names = [item['name'] for item in added['objects']]
            self.assertTrue(any(name.endswith(':node:n:1') for name in names))
            self.assertTrue(any(name.endswith(':node:s:1') for name in names))
            self.assertEqual(added['component_id'], 'flow')
            self.assertIsNotNone(added['sidecar']['part'])
            with ZipFile(deck) as package:
                root, boxes = _boxes(package.read('ppt/slides/slide1.xml'))
                self.assertIn('-0.0', ET.fromstring(package.read(added['sidecar']['part'].lstrip('/'))).text)
                self.assertNotEqual(package.read('ppt/presentation.xml'), b'')
            self.assertNotEqual(added['scale'], 1)
            self.assertEqual(root.find('.//a:highlight/a:srgbClr', NS).get('val'), 'FFFFFF')
            size = ET.fromstring(ZipFile(deck).read('ppt/presentation.xml')).find('p:sldSz', NS)
            self.assertEqual((size.get('cx'), size.get('cy')), ('12192000', '6858000'))
            self.assertEqual(ET.fromstring(before).find('p:sldSz', NS).get('cx'), size.get('cx'))
            ids = [item.get('id') for item in root.findall('.//p:cNvPr', NS)]
            self.assertEqual(len(ids), len(set(ids)))
            for item in added['objects']:
                self.assertIn(str(item['shape_id']), ids)
                self.assertEqual(boxes[str(item['shape_id'])]['name'], item['name'])
            for connector in root.findall('.//p:cxnSp', NS):
                for end in connector.findall('.//a:stCxn', NS) + connector.findall('.//a:endCxn', NS):
                    self.assertIn(end.get('id'), ids)
                self.assertEqual(connector.find('.//a:prstGeom', NS).get('prst'), 'bentConnector3')
            for item in boxes.values():
                if not str(item['name']).startswith('DiagramEngine:'):
                    continue
                x, y, w, h = item['box']
                self.assertGreaterEqual(x, frame.left - 2)
                self.assertGreaterEqual(y, frame.top - 2)
                self.assertLessEqual(x + w, frame.left + frame.width + 2)
                self.assertLessEqual(y + h, frame.top + frame.height + 2)
            titled = AddToSlide(diagram, SlideTargetParams(str(deck), 0), frame, SlideExportParams(title=True))
            self.assertTrue(any(item['name'].endswith(':title') for item in titled['objects']))
            with ZipFile(deck) as package:
                titled_slide = ET.fromstring(package.read('ppt/slides/slide1.xml'))
            title = next(shape for shape in titled_slide.findall('.//p:sp', NS)
                         if shape.find('p:nvSpPr/p:cNvPr', NS).get('name').endswith(':title'))
            self.assertEqual(title.find('p:spPr/a:solidFill/a:srgbClr', NS).get('val'), 'F4F7FB')
            picture = folder / 'component.png'
            _png(picture)
            refused = Diagram([Node('a', NodeParams=NodeParams(shape='image'), ImageParams=ImageParams(src='https://example.invalid/a.png'))], id='img')
            with self.assertRaises(ValueError) as caught:
                AddToSlide(refused, SlideTargetParams(str(deck), 0), frame, SlideExportParams(fallback='refuse'))
            self.assertIn('SLIDES_UNSUPPORTED', str(caught.exception))
            with self.assertRaises(ValueError) as caught:
                AddToSlide(refused, SlideTargetParams(str(deck), 0), frame, SlideExportParams(fallback='picture'))
            self.assertIn('SLIDES_PICTURE_REQUIRED', str(caught.exception))
            fallback = AddToSlide(refused, SlideTargetParams(str(deck), 0), frame, SlideExportParams(picture=str(picture), alt_text='Rendered'))
            self.assertEqual(fallback['editability'], 'fallback-picture')
            self.assertEqual(fallback['objects'][0]['editability'], 'fallback-picture')

    def test_libreoffice_round_trip_and_edit(self):
        if shutil.which('soffice') is None:
            self.skipTest('LibreOffice is not installed')
        diagram = _diagram()
        folder = EVIDENCE / 'libreoffice'
        folder.mkdir(exist_ok=True)
        deck = folder / 'round.pptx'
        _deck(deck)
        frame = PptxFrameParams(700000, 600000, 7000000, 4200000)
        original = AddToSlide(diagram, SlideTargetParams(str(deck), 0), frame)
        converted = folder / 'converted'
        converted.mkdir(exist_ok=True)
        _soffice(deck, converted, 'pptx')
        reopened = converted / 'round.pptx'
        from pptx import Presentation
        presentation = Presentation(str(reopened))
        names = {shape.name for shape in presentation.slides[0].shapes}
        # Grouped children may not appear in the high-level shape list. Read XML.
        root, boxes = _boxes(ZipFile(reopened).read('ppt/slides/slide1.xml'))
        for item in original['objects']:
            self.assertIn(item['name'], {box['name'] for box in boxes.values()})
        ids = {item.get('id') for item in root.findall('.//p:cNvPr', NS)}
        for connector in root.findall('.//p:cxnSp', NS):
            for end in connector.findall('.//a:stCxn', NS) + connector.findall('.//a:endCxn', NS):
                self.assertIn(end.get('id'), ids)
        pdf = folder / 'pdf'
        pdf.mkdir(exist_ok=True)
        _soffice(deck, pdf, 'pdf')
        rendered = pdf / 'round.pdf'
        self.assertTrue(rendered.exists() and rendered.stat().st_size > 1000)
        if shutil.which('pdftoppm'):
            subprocess.run(['pdftoppm', '-png', str(rendered), str(pdf / 'page')], check=True, timeout=60)
            self.assertTrue(any(pdf.glob('page*.png')))
        # Move one node with python-pptx, then ask LibreOffice to re-save.
        moved = folder / 'moved.pptx'
        shutil.copy(deck, moved)
        presentation = Presentation(str(moved))
        target = None
        for element in presentation.slides[0].shapes._spTree.iter():
            if element.tag.endswith('}cNvPr') and element.get('name', '').endswith(':node:s:1'):
                host = element.getparent().getparent()
                off = host.find('.//{http://schemas.openxmlformats.org/drawingml/2006/main}off')
                off.set('x', str(int(off.get('x')) + 600000))
                target = element.get('id')
                break
        self.assertIsNotNone(target)
        presentation.save(moved)
        before_root, before_boxes = _boxes(ZipFile(moved).read('ppt/slides/slide1.xml'))
        before_connector = before_root.find('.//p:cxnSp', NS)
        before_ids = (before_connector.find('.//a:stCxn', NS).get('id'), before_connector.find('.//a:endCxn', NS).get('id'))
        before_gap = _gap(before_boxes[target]['box'], before_boxes[before_connector.find('.//p:cNvPr', NS).get('id')]['box'])
        edited = folder / 'edited'
        edited.mkdir(exist_ok=True)
        _soffice(moved, edited, 'pptx')
        after_root, after_boxes = _boxes(ZipFile(edited / 'moved.pptx').read('ppt/slides/slide1.xml'))
        after_connector = after_root.find('.//p:cxnSp', NS)
        after_ids = (after_connector.find('.//a:stCxn', NS).get('id'), after_connector.find('.//a:endCxn', NS).get('id'))
        before_names = tuple(before_boxes[item]['name'] for item in before_ids)
        after_names = tuple(after_boxes[item]['name'] for item in after_ids)
        # LibreOffice 24.2 rewrites cNvPr ids. The attachment is the same named shapes and sites.
        self.assertEqual(after_names, before_names)
        self.assertEqual(before_connector.find('.//a:stCxn', NS).get('idx'), after_connector.find('.//a:stCxn', NS).get('idx'))
        self.assertEqual(before_connector.find('.//a:endCxn', NS).get('idx'), after_connector.find('.//a:endCxn', NS).get('idx'))
        after_gap = _gap(after_boxes[after_ids[1]]['box'], after_boxes[after_connector.find('.//p:cNvPr', NS).get('id')]['box'])
        uno = _uno_edit(folder, deck)
        report = {
            'libreoffice': subprocess.run([shutil.which('soffice.com') or 'soffice', '--version'], capture_output=True, text=True, check=True, timeout=30).stdout.strip(),
            'round_trip_objects': len(original['objects']),
            'pdf': str(rendered),
            'python_pptx_edit': {'shape_id': target, 'connector_ids_before': before_ids, 'connector_ids_after': list(after_ids), 'endpoint_names': list(after_names), 'gap_before': before_gap, 'gap_after': after_gap, 'libreoffice_renumbers_shape_ids': list(before_ids) != list(after_ids)},
            'uno': uno,
            'note': 'LibreOffice Impress is not Microsoft PowerPoint. No Microsoft PowerPoint process was available.',
        }
        (EVIDENCE / 'libreoffice.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
        self.assertLess(after_gap, max(before_gap, 1))
        self.assertLess(after_gap, 400000)

    def test_r_parity(self):
        if shutil.which('Rscript') is None:
            self.skipTest('R is not installed')
        script = Path(__file__).with_name('slides_conformance.R')
        diagram = _diagram()
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            component = folder / 'component.json'
            from diagramengine import Save
            Save(diagram, component)
            python_deck = folder / 'python.pptx'
            r_deck = folder / 'r.pptx'
            _deck(python_deck)
            _deck(r_deck)
            frame = {'left': 600000, 'top': 500000, 'width': 6000000, 'height': 4000000}
            python_manifest = AddToSlide(diagram, SlideTargetParams(str(python_deck), 0), PptxFrameParams(**frame))
            result = subprocess.run(['Rscript', str(script), str(component), str(r_deck), '0', json.dumps(frame)], capture_output=True, text=True, timeout=120)
            self.assertEqual(result.returncode, 0, result.stderr)
            r_manifest = json.loads(result.stdout)
            (EVIDENCE / 'r-parity.json').write_text(result.stdout + '\n', encoding='utf-8')
            self.assertEqual(r_manifest['executor'], 'python')
            self.assertEqual([(item['name'], item['kind']) for item in r_manifest['objects']], [(item['name'], item['kind']) for item in python_manifest['objects']])
            self.assertEqual(r_manifest['editability'], python_manifest['editability'])


def _uno_edit(folder, deck):
    if shutil.which('soffice') is None:
        return {'attempted': False, 'reason': 'soffice missing'}
    try:
        import uno
        from com.sun.star.awt import Point
        from com.sun.star.beans import PropertyValue
    except Exception as error:
        return {'attempted': False, 'reason': 'python3-uno is not importable: ' + str(error)}
    with socket.socket() as probe:
        probe.bind(('127.0.0.1', 0))
        port = probe.getsockname()[1]
    profile = Path(tempfile.mkdtemp(prefix='lo-uno-'))
    process = subprocess.Popen(['soffice', f'-env:UserInstallation={profile.as_uri()}', '--headless', '--norestore', '--accept=socket,host=127.0.0.1,port=%d;urp;StarOffice.ComponentContext' % port], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(40):
            try:
                with socket.create_connection(('127.0.0.1', port), 0.5):
                    break
            except OSError:
                time.sleep(0.25)
        else:
            return {'attempted': True, 'edited_in_libreoffice': False, 'reason': 'UNO socket did not open'}
        context = uno.getComponentContext()
        resolver = context.ServiceManager.createInstanceWithContext('com.sun.star.bridge.UnoUrlResolver', context)
        remote = resolver.resolve('uno:socket,host=127.0.0.1,port=%d;urp;StarOffice.ComponentContext' % port)
        desktop = remote.ServiceManager.createInstanceWithContext('com.sun.star.frame.Desktop', remote)
        hidden = PropertyValue()
        hidden.Name = 'Hidden'
        hidden.Value = True
        document = desktop.loadComponentFromURL(uno.systemPathToFileUrl(str(Path(deck).resolve())), '_blank', 0, (hidden,))
        page = document.getDrawPages().getByIndex(0)

        def find(container, suffix):
            for index in range(container.getCount()):
                shape = container.getByIndex(index)
                name = shape.getName() if hasattr(shape, 'getName') else ''
                if name.endswith(suffix):
                    return shape
                if hasattr(shape, 'getCount'):
                    found = find(shape, suffix)
                    if found is not None:
                        return found
            return None

        shape = find(page, ':node:s:1')
        if shape is None:
            document.close(False)
            return {'attempted': True, 'edited_in_libreoffice': False, 'reason': 'UNO could not find the named node'}
        position = shape.getPosition()
        shape.setPosition(Point(position.X + 1200, position.Y))
        saved = Path(folder) / 'uno.pptx'
        export_filter = PropertyValue()
        export_filter.Name = 'FilterName'
        export_filter.Value = 'Impress MS PowerPoint 2007 XML'
        document.storeToURL(uno.systemPathToFileUrl(str(saved.resolve())), (export_filter,))
        document.close(True)
        root, _boxes_after = _boxes(ZipFile(saved).read('ppt/slides/slide1.xml'))
        connector = root.find('.//p:cxnSp', NS)
        ends = (connector.find('.//a:stCxn', NS).get('id'), connector.find('.//a:endCxn', NS).get('id'))
        return {'attempted': True, 'edited_in_libreoffice': True, 'connector_ids': ends, 'output': str(saved)}
    except Exception as error:
        return {'attempted': True, 'edited_in_libreoffice': False, 'reason': str(error)}
    finally:
        process.terminate()
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill()


if __name__ == '__main__':
    unittest.main()
