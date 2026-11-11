import unittest,copy,tempfile,json
from pathlib import Path
from diagramengine import *
class DeclaredPorts7(unittest.TestCase):
 def fixture(self):
  return Diagram([Node(1,'Producer',ports=[Port('out',direction='output',value_type='Observation',max_connections=1)],metadata={'ulp':1.0000000000000002,'zero':'-0'}),Node('1','Consumer',NodeContentParams=NodeContentParams(kind='uml-component',details='Prepared input'),ports=[Port('in',side='left',direction='input',value_type='Observation',max_connections=1)])],[Edge('link',1,'1',EdgeParams=EdgeParams(source_port='out',target_port='in'))],id='ports7')
 def test_constraints_roundtrip(self):
  d=self.fixture();original=copy.deepcopy(d)
  for mode in ['concise','complete']:
   scope={};exec(Code(d,mode=mode),scope);self.assertEqual(scope['diagram'],d)
  with tempfile.TemporaryDirectory() as folder:
   p=Path(folder)/'diagram.json';Save(d,p);self.assertEqual(Open(p),d)
   Export(d,Path(folder)/'diagram.html');Export(d,Path(folder)/'diagram.pptx')
  for field,value in [('value_type','Other'),('max_connections',0)]:
   bad=copy.deepcopy(d);bad['nodes'][1]['ports'][0][field]=value
   with self.assertRaisesRegex(ValueError,'types must match|capacity exceeded'):Open(bad)
  bad=copy.deepcopy(d);bad['edges'].append(Edge('second',1,'1',EdgeParams=EdgeParams(source_port='out',target_port='in')))
  with self.assertRaisesRegex(ValueError,'capacity exceeded'):Open(bad)
  self.assertEqual(d,original)
  # Untyped default-node attachments are a distinct supported choice.
  untyped=copy.deepcopy(d);untyped['edges'].append(Edge('default',1,'1'));self.assertEqual(len(Open(untyped)['edges']),2)
 def test_missing_typed_endpoint_diagnostic(self):
  d=self.fixture()
  original=copy.deepcopy(d)
  for missing,display in [('missing','"missing"'),(2,'2')]:
   broken=copy.deepcopy(d)
   broken['edges'][0]['target']=missing
   with self.assertRaisesRegex(ValueError,f'edge "link" target {display} does not identify a node'):
    Open(broken)
  self.assertEqual(d,original)
 def test_retained_labels_keep_typed_identity_and_detachment(self):
  d=self.fixture()
  d['nodes'][0]['metadata']['zero']=-0.0
  edited=Update(d,target=1,label='Reviewed '+chr(955))
  self.assertEqual(edited['nodes'][1],d['nodes'][1])
  self.assertEqual(edited['edges'],d['edges'])
  self.assertEqual(edited['nodes'][0]['metadata']['zero'].hex(),'-0x0.0p+0')
  edited['nodes'][1]['metadata']['detached']=True
  self.assertNotIn('detached',d['nodes'][1]['metadata'])
  for bad in [False,17,chr(0),chr(0xD800)]:
   with self.assertRaises(ValueError):Update(d,target=1,label=bad)
  with self.assertRaisesRegex(ValueError,'exceeds 20 MB'):
   Update(d,target=1,label='x'*20_000_000)
 def test_prepared_tables(self):
  import polars as pl
  nodes=pl.DataFrame({'id':['a','b'],'label':['Producer','Consumer'],'kind':['service','uml-component'],'ports':[[{'id':'out','direction':'output','value_type':'Observation','max_connections':1}],[{'id':'in','direction':'input','value_type':'Observation','max_connections':1}]],'supplied':[1.0000000000000002,0.0000000000000002]})
  edges=pl.DataFrame({'id':['e'],'source':['a'],'target':['b'],'source_port':['out'],'target_port':['in'],'routing':['orthogonal'],'supplied':[1.0000000000000002]})
  d=Diagram(nodes,edges,id='prepared-ports7');self.assertEqual(d['nodes'][0]['metadata']['supplied'],1.0000000000000002);self.assertEqual(d['edges'][0]['EdgeParams']['source_port'],'out');self.assertEqual(d['nodes'][1]['ports'][0]['value_type'],'Observation');self.assertNotIn('ports',d['nodes'][0]['metadata'])
  invalid=nodes.with_columns(pl.Series('ports',[[{'id':'out','typo':True}],[]],strict=False))
  with self.assertRaises(ValueError):Diagram(invalid)
 def test_upgrade_without_mutation(self):
  old=self.fixture();old['version']=4
  for n in old['nodes']:
   for p in n['ports']:p.pop('value_type');p.pop('max_connections')
  original=copy.deepcopy(old);current=Open(old);self.assertEqual(current['version'],5);self.assertEqual(old,original);self.assertIsNone(current['nodes'][0]['ports'][0]['max_connections'])
if __name__=='__main__':unittest.main()
