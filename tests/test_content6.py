import unittest, tempfile, copy, zipfile, json
from pathlib import Path
from xml.etree import ElementTree as ET
from diagramengine import *

class TechnicalContentTests(unittest.TestCase):
    def fixture(self):
        return Diagram([
            Node('order','Order',NodeContentParams=NodeContentParams(kind='uml-class',details='+ id: supplied string\n+ amount: binary64',footer='+ approve(): Decision',stereotype='domain'),metadata={'ulp':1.0000000000000002}),
            Node('entity','PreparedObservation',NodeContentParams=NodeContentParams(kind='erd-entity',details='PK observation_id\nFK batch_id',footer='quantity: supplied decimal string')),
            Node('service','Review service',NodeContentParams=NodeContentParams(kind='service',details='Explicit supplied dependencies',stereotype='component'))],
            [Edge('uses','order','service','uses',EdgeParams=EdgeParams(routing='orthogonal'))],
            id='technical-content-6',title='Typed technical content \u03bb',LayoutParams=LayoutParams(algorithm='elk-layered'),metadata={'scope':'Illustrative supplied technical structure; no inferred science'})
    def test_semantic_records_and_code(self):
        d=self.fixture();original=copy.deepcopy(d)
        self.assertEqual(d['version'],4)
        for mode in ['concise','complete']:
            scope={};exec(Code(d,mode=mode),scope);self.assertEqual(scope['diagram'],d)
        changed=Update(d,'order',NodeContentParams=NodeContentParams(kind='uml-class',details='Only supplied rows',footer='No execution'))
        self.assertEqual(changed['nodes'][0]['NodeParams'],d['nodes'][0]['NodeParams']);self.assertEqual(d,original)
        self.assertIn('NodeContentParams',Discover('Node')['Node'])
        with tempfile.TemporaryDirectory() as folder:
            Save(d,Path(folder)/'native.json');self.assertEqual(Open(Path(folder)/'native.json'),d)
    def test_shape_and_connectivity_refusals(self):
        for kwargs in [dict(NodeContentParams=NodeContentParams(details='hidden')),dict(NodeParams=NodeParams(shape='ellipse'),NodeContentParams=NodeContentParams(kind='uml-class')),dict(NodeContentParams=NodeContentParams(kind='bpmn-start',details='not an event body'))]:
            with self.assertRaises(ValueError):Diagram([Node('bad',**kwargs)])
        nodes=[Node('start','Start',NodeContentParams=NodeContentParams(kind='bpmn-start')),Node('end','End',NodeContentParams=NodeContentParams(kind='bpmn-end'))]
        d=Diagram(nodes,[Edge('ok','start','end')]);self.assertEqual(d['nodes'][0]['NodeParams']['width'],d['nodes'][0]['NodeParams']['height'])
        for e in [Edge('bad','end','start'),Edge('bad','start','end',EdgeParams=EdgeParams(direction='bidirectional'))]:
            with self.assertRaises(ValueError):Diagram(nodes,[e])
        with self.assertRaises(ValueError):Update(d,'start',NodeContentParams=NodeContentParams(kind='bpmn-end'))
    def test_prepared_polars_technical_columns(self):
        import polars as pl
        rows=pl.DataFrame({'id':['a','b'],'label':['Observation','Service'],'kind':['erd-entity','service'],'details':['PK observation_id','Explicit dependencies'],'supplied':[1.0000000000000002,0.0000000000000002]})
        d=Diagram(rows,id='prepared-technical')
        self.assertEqual(d['nodes'][0]['NodeContentParams']['kind'],'erd-entity');self.assertEqual(d['nodes'][0]['NodeContentParams']['details'],'PK observation_id')
        self.assertEqual(d['nodes'][0]['metadata']['supplied'],1.0000000000000002);self.assertEqual(d['nodes'][1]['metadata']['supplied'],0.0000000000000002)
        self.assertNotIn('kind',d['nodes'][0]['metadata']);self.assertGreaterEqual(d['nodes'][0]['NodeParams']['height'],100)
    def test_native_editable_powerpoint(self):
        d=self.fixture()
        with tempfile.TemporaryDirectory() as folder:
            p=Path(folder)/'technical.pptx';Export(d,p)
            with zipfile.ZipFile(p) as z:
                ns={'p':'http://schemas.openxmlformats.org/presentationml/2006/main','a':'http://schemas.openxmlformats.org/drawingml/2006/main'}
                root=ET.fromstring(z.read('ppt/slides/slide1.xml'));texts=[v.text for v in root.findall('.//a:t',ns)];ids=[v.attrib['id'] for v in root.findall('.//p:cNvPr',ns)]
                self.assertIn('+ approve(): Decision',texts);self.assertIn('PK observation_id',texts);self.assertEqual(len(ids),len(set(ids)))
                self.assertGreaterEqual(len(root.findall('.//p:grpSp',ns)),3);self.assertTrue(root.findall('.//a:stCxn',ns));self.assertTrue(root.findall('.//a:endCxn',ns))
                native=json.loads(ET.fromstring(z.read('customXml/item1.xml')).text);self.assertEqual(native['document'],d);self.assertGreaterEqual(len([v for v in native['objects'] if v['kind']=='node-content']),7)
            short=Update(d,'order',NodeParams=NodeParams(x=0,y=0,height=40))
            with self.assertRaisesRegex(ValueError,'compartments exceed'):Export(short,Path(folder)/'short.pptx')
    def test_interchange_keeps_exact_content(self):
        d=self.fixture()
        with tempfile.TemporaryDirectory() as folder:
            for format in ['mermaid','dot','drawio']:
                p=Path(folder)/('external.'+format);Export(d,p,format=format);self.assertEqual(Import(p),d)
                if format=='drawio':
                    xml=ET.fromstring(p.read_text(encoding='utf8'));self.assertTrue(any('\n' in cell.get('value','') for cell in xml.findall('.//mxCell')))
                parsed=Import(p,preserve=False);self.assertEqual(len(parsed['nodes']),3)
                p.write_text(p.read_text(encoding='utf8').replace('Review service','Changed service'),encoding='utf8')
                with self.assertRaisesRegex(ValueError,'stale'):Import(p)

if __name__=='__main__':unittest.main()
