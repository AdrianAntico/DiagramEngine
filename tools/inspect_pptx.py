"""Structural verification, separate from actual PowerPoint rendering/edit tests."""
from pathlib import Path
from zipfile import ZipFile
import xml.etree.ElementTree as E
import json,sys,posixpath
NS={'p':'http://schemas.openxmlformats.org/presentationml/2006/main','a':'http://schemas.openxmlformats.org/drawingml/2006/main'}
def inspect(path,expected=None):
 with ZipFile(path) as z:
  assert z.testzip() is None
  names=set(z.namelist())
  for name in names:
   if name.endswith(('.xml','.rels')):E.fromstring(z.read(name))
   if name.endswith('.rels'):
    folder=posixpath.dirname(name).replace('/_rels','') if name!='_rels/.rels' else ''
    for rel in E.fromstring(z.read(name)):
     if rel.get('TargetMode')!='External':assert posixpath.normpath(posixpath.join(folder,rel.get('Target'))) in names,(name,rel.attrib)
  payload=json.loads(E.fromstring(z.read('customXml/item1.xml')).text)
  if expected is not None:assert payload['document']==expected
  tree=E.fromstring(z.read('ppt/slides/slide1.xml'));ids=[n.get('id') for n in tree.findall('.//p:cNvPr',NS)];assert len(ids)==len(set(ids))
  shapeids={n.get('id'):n.get('name') for n in tree.findall('.//p:cNvPr',NS)}
  for obj in payload['objects']:assert str(obj['object']) in shapeids
  for cxn in tree.findall('.//p:cxnSp',NS):
   for end in cxn.findall('.//a:stCxn',NS)+cxn.findall('.//a:endCxn',NS):assert end.get('id') in shapeids
  connectors=len(tree.findall('.//p:cxnSp',NS))
  assert connectors==sum(obj['kind'] in ('edge','edge-part') for obj in payload['objects'])
  assert sum(obj['kind']=='edge' for obj in payload['objects'])==len(payload['document']['edges'])
  assert len([v for v in shapeids.values() if v.startswith('DE node ')])==len(payload['document']['nodes'])
  groups=len(tree.findall('.//p:grpSp',NS));assert groups==sum(n['NodeParams']['shape']=='group' or n.get('NodeContentParams',{}).get('kind','plain') in ('uml-class','uml-component','erd-entity','service','bpmn-task') for n in payload['document']['nodes'])
  for kind in ['group','content-group']:
   expected_ids={n['id'] for n in payload['document']['nodes'] if (n['NodeParams']['shape']=='group' if kind=='group' else n.get('NodeContentParams',{}).get('kind','plain') in ('uml-class','uml-component','erd-entity','service','bpmn-task'))}
   assert {o['id'] for o in payload['objects'] if o['kind']==kind}==expected_ids
  for numeric in tree.findall('.//a:off',NS)+tree.findall('.//a:ext',NS)+tree.findall('.//a:alpha',NS):
   for value in numeric.attrib.values():int(value)
  return {'nativeNodes':len(payload['document']['nodes']),'nativeConnectors':connectors,'logicalEdges':len(payload['document']['edges']),'nestedGroups':groups,'objectMappings':len(payload['objects']),'exactNativeDocument':expected is not None,'slideXML':E.canonicalize(z.read('ppt/slides/slide1.xml'))}
if __name__=='__main__':
 fixture=json.loads(Path(sys.argv[1]).read_text(encoding='utf8'));results={}
 for f in sys.argv[2:]:
  result=inspect(f,fixture);result.pop('slideXML');results[Path(f).name]=result
 print(json.dumps(results,indent=2))
