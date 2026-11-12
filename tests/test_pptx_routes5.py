import tempfile, unittest, json
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET
from diagramengine import Diagram,Node,Edge,NodeParams,EdgeParams,LayoutParams,Export

class NativeRoutes(unittest.TestCase):
 def test_backward_routes_preserve_ports_and_source(self):
  with tempfile.TemporaryDirectory() as folder:
   for direction,x1,x2 in [('LR',400,20),('RL',20,400)]:
    for routing,preset in [('orthogonal','bentConnector5'),('straight','line'),('curve','curvedConnector5')]:
     d=Diagram([Node('a',NodeParams=NodeParams(x=x1,y=20)),Node('b',NodeParams=NodeParams(x=x2,y=240))],[Edge('e','a','b',EdgeParams=EdgeParams(routing=routing))],LayoutParams=LayoutParams(direction=direction))
     original=json.dumps(d,sort_keys=True);path=Path(folder)/(direction+routing+'.pptx');Export(d,path)
     with ZipFile(path) as z:
      slide=ET.fromstring(z.read('ppt/slides/slide1.xml'));a='{http://schemas.openxmlformats.org/drawingml/2006/main}';p='{http://schemas.openxmlformats.org/presentationml/2006/main}'
      edge=slide.find('.//'+p+'cxnSp');geom=edge.find('.//'+a+'prstGeom');self.assertEqual(geom.get('prst'),preset)
      start=edge.find('.//'+a+'stCxn');end=edge.find('.//'+a+'endCxn');self.assertEqual((start.get('idx'),end.get('idx')),('3','1')if direction=='LR'else('1','3'))
      if routing in ('orthogonal','curve'):
       v={n.get('name'):int(n.get('fmla').split()[1])for n in geom.findall('.//'+a+'gd')};self.assertLess(v['adj1'],0);self.assertGreater(v['adj3'],100000);self.assertEqual(v['adj2'],50000)
      payload=json.loads(ET.fromstring(z.read('customXml/item1.xml')).text);self.assertEqual(payload['document'],d)
     self.assertEqual(json.dumps(d,sort_keys=True),original)

class ExtendedNativeRoutes(unittest.TestCase):
 def test_horizontal_vertical_and_level_routes(self):
  with tempfile.TemporaryDirectory()as folder:
   for direction,first,second in [('LR',(400,20),(20,20)),('RL',(20,20),(400,20)),('TB',(20,400),(20,20)),('BT',(20,20),(20,400)),('TB',(220,400),(20,20)),('BT',(20,20),(220,400))]:
    d=Diagram([Node('a',NodeParams=NodeParams(x=first[0],y=first[1])),Node('b',NodeParams=NodeParams(x=second[0],y=second[1]))],[Edge('e','a','b',EdgeParams=EdgeParams(routing='orthogonal'))],LayoutParams=LayoutParams(direction=direction))
    path=Path(folder)/(direction+str(first[0])+'.pptx');Export(d,path)
    with ZipFile(path)as z:
     root=ET.fromstring(z.read('ppt/slides/slide1.xml'));a='{http://schemas.openxmlformats.org/drawingml/2006/main}';p='{http://schemas.openxmlformats.org/presentationml/2006/main}';edge=root.find('.//'+p+'cxnSp');geom=edge.find('.//'+a+'prstGeom');self.assertEqual(geom.get('prst'),'bentConnector5')
     sites=(edge.find('.//'+a+'stCxn').get('idx'),edge.find('.//'+a+'endCxn').get('idx'));self.assertEqual(sites,{'LR':('3','1'),'RL':('1','3'),'TB':('2','0'),'BT':('0','2')}[direction])
     values={g.get('name'):int(g.get('fmla').split()[1])for g in geom.findall('.//'+a+'gd')};self.assertLess(values['adj1'],0);self.assertGreater(values['adj3'],100000);self.assertTrue(all(abs(v)<2147483647 for v in values.values()))
