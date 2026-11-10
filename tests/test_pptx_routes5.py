import tempfile, unittest, json
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET
from diagramengine import Diagram,Node,Edge,NodeParams,EdgeParams,LayoutParams,Export

class NativeRoutes(unittest.TestCase):
 def test_backward_routes_preserve_ports_and_source(self):
  with tempfile.TemporaryDirectory() as folder:
   for direction,x1,x2 in [('LR',400,20),('RL',20,400)]:
    for routing,preset in [('orthogonal','bentConnector5'),('straight','line'),('curve','curvedConnector3')]:
     d=Diagram([Node('a',NodeParams=NodeParams(x=x1,y=20)),Node('b',NodeParams=NodeParams(x=x2,y=240))],[Edge('e','a','b',EdgeParams=EdgeParams(routing=routing))],LayoutParams=LayoutParams(direction=direction))
     original=json.dumps(d,sort_keys=True);path=Path(folder)/(direction+routing+'.pptx');Export(d,path)
     with ZipFile(path) as z:
      slide=ET.fromstring(z.read('ppt/slides/slide1.xml'));a='{http://schemas.openxmlformats.org/drawingml/2006/main}';p='{http://schemas.openxmlformats.org/presentationml/2006/main}'
      edge=slide.find('.//'+p+'cxnSp');geom=edge.find('.//'+a+'prstGeom');self.assertEqual(geom.get('prst'),preset)
      start=edge.find('.//'+a+'stCxn');end=edge.find('.//'+a+'endCxn');self.assertEqual((start.get('idx'),end.get('idx')),('3','1')if direction=='LR'else('1','3'))
      if routing=='orthogonal':
       v={n.get('name'):int(n.get('fmla').split()[1])for n in geom.findall('.//'+a+'gd')};self.assertLess(v['adj1'],0);self.assertGreater(v['adj3'],100000);self.assertEqual(v['adj2'],50000)
      payload=json.loads(ET.fromstring(z.read('customXml/item1.xml')).text);self.assertEqual(payload['document'],d)
     self.assertEqual(json.dumps(d,sort_keys=True),original)
