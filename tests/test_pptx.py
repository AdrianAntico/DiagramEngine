import unittest,tempfile,json
from pathlib import Path
from zipfile import ZipFile
import xml.etree.ElementTree as E
from diagramengine import *

class PowerPoint(unittest.TestCase):
 def test_automatic_same_side_loops_have_exterior_native_elbows(self):
  ns={'p':'http://schemas.openxmlformats.org/presentationml/2006/main',
      'a':'http://schemas.openxmlformats.org/drawingml/2006/main'}
  positions={'top':(360,0), 'left':(0,180), 'bottom':(360,400), 'right':(720,180)}
  document=Diagram([
   Node(side,side,NodeParams=NodeParams(x=x,y=y,width=180,height=120),
        ports=[Port('out',side=side,offset=.75),Port('back',side=side,offset=.25)])
   for side,(x,y) in positions.items()
  ],[
   Edge(side,side,side,EdgeParams=EdgeParams(routing='orthogonal',source_port='out',target_port='back'))
   for side in positions
  ])
  with tempfile.TemporaryDirectory() as folder:
   path=Path(folder)/'loops.pptx'
   Export(document,path)
   with ZipFile(path) as package:
    slide=E.fromstring(package.read('ppt/slides/slide1.xml'))
    presentation=E.fromstring(package.read('ppt/presentation.xml'))
    archived=json.loads(E.fromstring(package.read('customXml/item1.xml')).text)['document']
  self.assertEqual(document,archived)
  bounds=presentation.find('p:sldSz',ns)
  self.assertEqual((int(bounds.get('cx')),int(bounds.get('cy'))),(1016*9525,636*9525))
  connectors=slide.findall('.//p:cxnSp',ns)
  self.assertEqual(len(connectors),4)
  for connector,side in zip(connectors,positions):
   attachments=connector.find('p:nvCxnSpPr/p:cNvCxnSpPr',ns)
   start,end=(attachments.find('a:'+role+'Cxn',ns) for role in ('st','end'))
   self.assertEqual(start.get('id'),end.get('id'))
   self.assertNotEqual(start.get('idx'),end.get('idx'))
   geometry=connector.find('p:spPr/a:prstGeom',ns)
   self.assertEqual(geometry.get('prst'),'bentConnector3')
   expected_guide=-11200000 if side in ('top','left') else 11200000
   self.assertEqual(geometry.find('a:avLst/a:gd',ns).get('fmla'),f'val {expected_guide}')
   normal_extent=connector.find('p:spPr/a:xfrm/a:ext',ns).get('cx')
   self.assertEqual(int(normal_extent),2381)

 def test_bounded_compartment_padding_keeps_font_and_refuses_unfittable_text(self):
  style=NodeStyleParams(font_family='Arial',font_size=9,border_width=1)
  text=NodeContentParams(kind='uml-class',details='+ property\n...',footer='+ method\n...')
  def card(height,content=text):
   return Diagram([Node('io','I/O class',NodeParams=NodeParams(x=0,y=0,width=59,height=height),
                        NodeStyleParams=style,NodeContentParams=content)],id='compact-card-fixture')
  ns={'p':'http://schemas.openxmlformats.org/presentationml/2006/main',
      'a':'http://schemas.openxmlformats.org/drawingml/2006/main'}
  with tempfile.TemporaryDirectory() as folder:
   path=Path(folder)/'compartments.pptx'
   for height,mode in ((74,'noAutofit'),(180,'normAutofit')):
    original=card(height)
    Export(original,path)
    with ZipFile(path) as archive:
     slide=E.fromstring(archive.read('ppt/slides/slide1.xml'))
    body=slide.findall('.//p:txBody',ns)
    self.assertEqual(len(body),3)
    self.assertTrue(all(item.find('a:bodyPr/a:'+mode,ns) is not None for item in body))
    self.assertEqual({run.get('sz') for run in slide.findall('.//a:rPr',ns)},{'675'})
    self.assertEqual(original,card(height))
    path.unlink()
   unsupported=(NodeContentParams(kind='uml-class',details=value+'\n...',footer='+ method\n...')
                for value in ('A deliberately overlong authored line','QQQQQQQQ','\u00c6'))
   for height,content in ((54,text),*((74,value) for value in unsupported)):
    with self.assertRaisesRegex(ValueError,'Technical compartments exceed node height'):
     Export(card(height,content),path)
    self.assertFalse(path.exists())

 def test_explicit_arial_rows_rescue_falsely_wrapped_technical_text(self):
  from diagramengine.pptx import drawing
  style=NodeStyleParams(font_family='Arial',font_size=14)
  def card(body):
   return Diagram([Node('input','Input schema',NodeParams(x=0,y=0,width=300,height=120),
                        NodeStyleParams=style,NodeContentParams=NodeContentParams(kind='erd-entity',details=body))])
  exact='source: resourceReferenceChoice\nparameters: array\nformat: string'
  document=card(exact)
  ns={'p':'http://schemas.openxmlformats.org/presentationml/2006/main',
      'a':'http://schemas.openxmlformats.org/drawingml/2006/main'}
  with tempfile.TemporaryDirectory() as folder:
   path=Path(folder)/'typed.pptx'
   Export(document,path)
   with ZipFile(path) as archive:
    root=E.fromstring(archive.read('ppt/slides/slide1.xml'))
    payload=json.loads(E.fromstring(archive.read('customXml/item1.xml')).text)
   tx=root.findall('.//p:txBody',ns)
   self.assertEqual(len(tx),2)
   self.assertTrue(all(body.find('a:bodyPr/a:noAutofit',ns) is not None for body in tx))
   self.assertEqual(tx[1].find('a:bodyPr',ns).get('lIns'),'76200')
   self.assertEqual([part.text for part in tx[1].findall('.//a:t',ns)],exact.split('\n'))
   self.assertEqual({run.get('sz') for run in root.findall('.//a:rPr',ns)},{'1050'})
   self.assertEqual(payload['document'],document)
   path.unlink()
   with self.assertRaisesRegex(ValueError,'Technical compartments exceed node height'):
    Export(card(exact.replace(exact.split('\n')[0],'W'*34)),path)
   self.assertFalse(path.exists())
   with self.assertRaisesRegex(ValueError,'Technical compartments exceed node height'):
    drawing(document,scale=.05)

 def test_compartment_dividers_have_distinct_typed_names(self):
  from diagramengine.pptx import drawing
  card=NodeContentParams(kind='service',details='Review record',footer='Signed')
  document=Diagram([Node(1,'Request',NodeParams=NodeParams(x=0,y=0,width=210,height=160),NodeContentParams=card),
                    Node('1','Review',NodeParams=NodeParams(x=240,y=0,width=210,height=160),NodeContentParams=card)])
  ns={'p':'http://schemas.openxmlformats.org/presentationml/2006/main'}
  with tempfile.TemporaryDirectory() as folder:
   path=Path(folder)/'compartments.pptx'
   Export(document,path)
   with ZipFile(path) as archive:
    slide=E.fromstring(archive.read('ppt/slides/slide1.xml'))
   names=[shape.get('name') for shape in slide.findall('.//p:cNvPr',ns)]
   dividers={name for name in names if name.startswith('DE compartment divider ')}
   self.assertEqual(dividers,{f'DE compartment divider {role} {identity}'
                              for role in ('details','footer') for identity in ('n:1','s:1')})
   self.assertEqual(len(names),len(set(names)))
  fragment=drawing(document,naming='contract',component_id='request')['body']
  slide=E.fromstring(f'<p:spTree xmlns:p="{ns["p"]}" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">{fragment}</p:spTree>')
  names=[shape.get('name') for shape in slide.findall('.//p:cNvPr',ns)]
  self.assertEqual({name for name in names if ':divider:' in name},
                   {f'DiagramEngine:request:divider:{role}:{identity}'
                    for role in ('details','footer') for identity in ('n:1','s:1')})
  self.assertEqual(len(names),len(set(names)))

 def test_borderless_node_has_explicit_no_line(self):
  d=Diagram([Node('plain', NodeStyleParams=NodeStyleParams(border_width=0)),
             Node('framed', NodeStyleParams=NodeStyleParams(border_width=2))])
  with tempfile.TemporaryDirectory() as t:
   path=Path(t)/'borders.pptx'
   Export(d,path)
   with ZipFile(path) as archive:
    root=E.fromstring(archive.read('ppt/slides/slide1.xml'))
  ns={'p':'http://schemas.openxmlformats.org/presentationml/2006/main',
      'a':'http://schemas.openxmlformats.org/drawingml/2006/main'}
  strokes={shape.find('p:nvSpPr/p:cNvPr',ns).get('name'):shape.find('p:spPr/a:ln',ns)
           for shape in root.findall('.//p:sp',ns)}
  self.assertIsNotNone(strokes['DE node s:plain'].find('a:noFill',ns))
  self.assertIsNotNone(strokes['DE node s:framed'].find('a:solidFill',ns))

 def test_native_shapes_groups_routes_styles_and_metadata(self):
  nodes=[Node('g','Container',NodeParams=NodeParams(shape='group',x=-40,y=-30,width=600,height=260))]
  shapes=['rectangle','roundrect','ellipse','diamond','note','group','image']
  nodes += [Node(str(i),f'Label {i}\n\u03bb & < >',NodeParams=NodeParams(parent='g',shape=s,x=i*65,y=45,width=60,height=100),metadata={'ulp':1.0000000000000002,'zero':'-0'}) for i,s in enumerate(shapes)]
  edges=[Edge(str(i),str(i),str(i+1),EdgeParams=EdgeParams(routing=['straight','orthogonal','curve'][i%3],direction=['directed','undirected','bidirectional'][i%3],arrowhead=['triangle','arrow','circle','none'][i%4])) for i in range(6)]
  d=Diagram(nodes,edges,id='pptx');before=json.dumps(d)
  with tempfile.TemporaryDirectory() as t:
   f=Path(t)/'diagram.pptx';Export(d,f)
   with ZipFile(f) as z:
    ns={'p':'http://schemas.openxmlformats.org/presentationml/2006/main','a':'http://schemas.openxmlformats.org/drawingml/2006/main'}
    tree=E.fromstring(z.read('ppt/slides/slide1.xml'));payload=json.loads(E.fromstring(z.read('customXml/item1.xml')).text)
    presentation=E.fromstring(z.read('ppt/presentation.xml'))
    archive= presentation.find('p:custDataLst/p:custData',ns)
    rel_namespace='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
    rid=archive.get('{'+rel_namespace+'}id')
    rels=E.fromstring(z.read('ppt/_rels/presentation.xml.rels'))
    self.assertTrue(any(r.get('Id')==rid and r.get('Type')==rel_namespace+'/customXml'
                        and r.get('Target')=='../customXml/item1.xml' for r in rels))
    properties=E.fromstring(z.read('customXml/_rels/item1.xml.rels'))
    self.assertTrue(any(r.get('Type')==rel_namespace+'/customXmlProps'
                        and r.get('Target')=='itemProps1.xml' for r in properties))
    self.assertIn('customXml/itemProps1.xml',z.namelist())
    self.assertEqual(payload['document'],d);self.assertEqual(Open(f.with_suffix('.diagram.json')),d);self.assertEqual(len(tree.findall('.//p:cxnSp',ns)),6);self.assertEqual(len(tree.findall('.//p:grpSp',ns)),2)
    groups=[n for n in nodes if n['NodeParams']['shape']=='group']
    self.assertEqual(len(payload['objects']),len(nodes)+len(edges)+len(groups))
    self.assertEqual({v['id'] for v in payload['objects'] if v['kind']=='group'},{n['id'] for n in groups})
    object_ids={v.get('id') for v in tree.findall('.//p:cNvPr',ns)}
    self.assertTrue(all(str(v['object']) in object_ids for v in payload['objects']))
    self.assertNotIn('ppt/media/',z.namelist())
  self.assertEqual(json.dumps(d),before)
 def test_dragged_caption_bounds_mapping_and_unchanged_document(self):
  ns={'p':'http://schemas.openxmlformats.org/presentationml/2006/main','a':'http://schemas.openxmlformats.org/drawingml/2006/main'}
  for dx,dy in [(1200,800),(-1200,-800),(0,0)]:
   d=Diagram([Node('g',NodeParams=NodeParams(shape='group',x=-70,y=40,width=550,height=200)),Node(1,NodeParams=NodeParams(parent='g',x=20,y=50)),Node('1',NodeParams=NodeParams(parent='g',x=300,y=50))],[Edge('caption',1,'1','Supplied \u03bb label\nSecond line',EdgeParams=EdgeParams(label_offset_x=dx,label_offset_y=dy),EdgeStyleParams=EdgeStyleParams(opacity=.8))],ThemeParams=ThemeParams(mode='ink',node_background='#193947'),metadata={'ulp':1.0000000000000002})
   before=json.dumps(d)
   with tempfile.TemporaryDirectory() as t:
    f=Path(t)/'caption.pptx';Export(d,f)
    with ZipFile(f) as z:
     tree=E.fromstring(z.read('ppt/slides/slide1.xml'));size=E.fromstring(z.read('ppt/presentation.xml')).find('p:sldSz',ns)
     ids=[v.get('id') for v in tree.findall('.//p:cNvPr',ns)];self.assertEqual(len(ids),len(set(ids)))
     # Transform child coordinates through every native group, without flattening it.
     def walk(parent,ox=0,oy=0):
      for v in parent:
       if v.tag=='{'+ns['p']+'}grpSp':
        xf=v.find('p:grpSpPr/a:xfrm',ns);off=xf.find('a:off',ns);child=xf.find('a:chOff',ns)
        walk(v,ox+int(off.get('x'))-int(child.get('x')),oy+int(off.get('y'))-int(child.get('y')))
       elif v.tag=='{'+ns['p']+'}sp':
        xf=v.find('p:spPr/a:xfrm',ns);off=xf.find('a:off',ns);ext=xf.find('a:ext',ns)
        x=ox+int(off.get('x'));y=oy+int(off.get('y'))
        self.assertGreaterEqual(x,0);self.assertGreaterEqual(y,0)
        self.assertLessEqual(x+int(ext.get('cx')),int(size.get('cx')))
        self.assertLessEqual(y+int(ext.get('cy')),int(size.get('cy')))
     walk(tree.find('p:cSld/p:spTree',ns))
     payload=json.loads(E.fromstring(z.read('customXml/item1.xml')).text)
     self.assertEqual(payload['document'],d)
     self.assertEqual(len([o for o in payload['objects'] if o['kind']=='edge-label']),1)
     highlights=tree.findall('.//a:highlight/a:srgbClr',ns)
     self.assertEqual([c.get('val') for c in highlights],['193947','193947'])
     self.assertEqual([c.find('a:alpha',ns).get('val') for c in highlights],['80000','80000'])
     for connection in tree.findall('.//a:stCxn',ns)+tree.findall('.//a:endCxn',ns):self.assertIn(connection.get('id'),ids)
   self.assertEqual(json.dumps(d),before)
 def test_caption_beyond_office_limit_refuses(self):
  with tempfile.TemporaryDirectory() as t:
   d=Diagram([Node('a'),Node('b')],[Edge('e','a','b','Far caption',EdgeParams=EdgeParams(label_offset_x=6000))])
   with self.assertRaisesRegex(ValueError,'including captions'):Export(d,Path(t)/'far.pptx')
 def test_vertical_connectors_and_radius(self):
  with tempfile.TemporaryDirectory() as t:
   for direction in ['TB','BT']:
    d=Diagram([Node('a',NodeParams=NodeParams(x=0,y=0),NodeStyleParams=NodeStyleParams(radius=18)),Node('b',NodeParams=NodeParams(x=240,y=240))],[Edge('e','a','b',EdgeParams=EdgeParams(routing='orthogonal'))],LayoutParams=LayoutParams(direction=direction))
    f=Path(t)/'vertical.pptx';Export(d,f)
    with ZipFile(f) as z:
     ns={'p':'http://schemas.openxmlformats.org/presentationml/2006/main','a':'http://schemas.openxmlformats.org/drawingml/2006/main'}
     tree=E.fromstring(z.read('ppt/slides/slide1.xml'));cx=tree.find('.//p:cxnSp',ns)
     self.assertEqual(cx.find('p:spPr/a:xfrm',ns).get('rot'),'5400000')
     self.assertEqual(cx.find('.//a:stCxn',ns).get('idx'),'2' if direction=='TB' else '0')
     self.assertEqual(cx.find('.//a:endCxn',ns).get('idx'),'0' if direction=='TB' else '2')
     self.assertEqual(tree.find('.//a:gd',ns).get('fmla'),'val 20000')
 def test_pptx_refuses_unrepresentable_control_text(self):
  with tempfile.TemporaryDirectory() as t:
   with self.assertRaisesRegex(ValueError,'XML-compatible'):Export(Diagram([Node('a','bad\x01')]),Path(t)/'x.pptx')
 def test_numeric_identity_storage_is_one_kind(self):
  with tempfile.TemporaryDirectory() as t:
   d=Diagram([Node(1.0),Node(2)], [Edge('e',1,2.0)])
   Export(d,Path(t)/'numeric.pptx')
 def test_external_image_not_fetched(self):
  with tempfile.TemporaryDirectory() as t:
   with self.assertRaisesRegex(ValueError,'inline PNG/JPEG'):Export(Diagram([Node('a',NodeParams=NodeParams(shape='image'),ImageParams=ImageParams(src='https://example.com/image.png'))]),Path(t)/'x.pptx')
 def test_extreme_canvas_refused(self):
  with tempfile.TemporaryDirectory() as t:
   distant=Node('a',NodeParams=NodeParams(x=6000,y=0))
   # Only the occupied span counts toward the native slide-size limit.
   Export(Diagram([distant]),Path(t)/'translated.pptx')
   with self.assertRaisesRegex(ValueError,'56 inches'):
    Export(Diagram([Node('origin', NodeParams=NodeParams(x=0,y=0)), distant]),Path(t)/'x.pptx')
 def test_export_does_not_require_presentation_runtime(self):
  with tempfile.TemporaryDirectory() as t:
   f=Path(t)/'empty.pptx';self.assertEqual(Export(Diagram(id='empty'),f),str(f));self.assertTrue(f.exists())

if __name__=='__main__':unittest.main()
