"""Frozen integration-service task through the actual official MCP transport.
Executed by the coding agent; not an independent model trial or a token benchmark.
"""
import asyncio,copy,json,os,sys,time
from pathlib import Path
from mcp import Client,StdioServerParameters
async def main():
 root=Path(sys.argv[1]).resolve();root.mkdir(exist_ok=True);calls=[]
 async with Client(StdioServerParameters(command=sys.executable,args=['-m','diagramengine','--workspace',str(root),'mcp'],env=dict(os.environ))) as client:
  tools=await client.list_tools();assert len(tools.tools)==23
  schema=next(t.input_schema for t in tools.tools if t.name=='diagram_update');assert 'ports' in schema['properties']
  async def call(name,args,refuse=False):
   start=time.perf_counter();r=await client.call_tool(name,args);calls.append({'operation':name,'seconds':time.perf_counter()-start,'error':r.is_error});
   if refuse:
    assert r.is_error;assert any('Declared port value types must match' in getattr(c,'text','') for c in r.content),r.model_dump_json();return r
   assert not r.is_error,r.model_dump_json();assert isinstance(r.structured_content,dict);return r.structured_content
  await call('diagram_discover',{'operation':'Port'})
  nodes=[]
  for ident,label,kind,ports in [('source','Prepared source','erd-entity',[{'id':'out','direction':'output','value_type':'Observation','max_connections':1}]),('validate','Validation service','uml-component',[{'id':'in','direction':'input','value_type':'Observation','max_connections':1},{'id':'out','direction':'output','value_type':'Validated','max_connections':1}]),('report','Report adapter','uml-component',[{'id':'in','direction':'input','value_type':'Validated','max_connections':1}])]:
   nodes.append(await call('diagram_node',{'id':ident,'label':label,'NodeContentParams':{'kind':kind,'details':'Prepared observations; no inferred relationships'},'ports':ports,'metadata':{'ulp':1.0000000000000002,'zero':'-0'}}))
  first=await call('diagram_edge',{'id':'source-validation','source':'source','target':'validate','label':'Supplied observations','EdgeParams':{'source_port':'out','target_port':'in','routing':'orthogonal'}})
  second=await call('diagram_edge',{'id':'validation-report','source':'validate','target':'report','label':'Supplied validated rows','EdgeParams':{'source_port':'out','target_port':'in','routing':'orthogonal'}})
  bad=copy.deepcopy(nodes);bad[2]['ports'][0]['value_type']='Other'
  await call('diagram_create',{'nodes':bad,'edges':[first,second],'id':'agent7'},True)
  d=await call('diagram_create',{'nodes':nodes,'edges':[first,second],'id':'agent7','title':'Prepared-data technical integration','LayoutParams':{'algorithm':'elk-layered'}})
  d=await call('diagram_arrange',{'document':d});initial=copy.deepcopy(d)
  selected=await call('diagram_inspect',{'document':d,'target':'validate'});assert selected['ports'][0]['value_type']=='Observation'
  await call('diagram_update',{'document':d,'target':'validate','ports':[{'id':'in','direction':'input','value_type':'Wrong'},{'id':'out','direction':'output','value_type':'Validated'}]},True)
  d=await call('diagram_update',{'document':d,'target':'validate','ports':[{'id':'in','direction':'input','value_type':'Observation','max_connections':2},{'id':'out','direction':'output','value_type':'Validated','max_connections':1}]})
  assert d['nodes'][0]==initial['nodes'][0] and d['nodes'][2]==initial['nodes'][2] and d['nodes'][1]['NodeParams']==initial['nodes'][1]['NodeParams'] and d['edges']==initial['edges']
  waypoints=[[-0.0,1.0000000000000002],[220,80]]
  e=await call('diagram_edge',{'id':'pinned','source':'source','target':'validate','EdgeParams':{'waypoints':waypoints}})
  assert e['EdgeParams']['waypoints']==waypoints and str(e['EdgeParams']['waypoints'][0][0])=='-0.0'
  e=await call('diagram_update',{'document':d,'target':'source-validation','kind':'edge','EdgeParams':{**d['edges'][0]['EdgeParams'],'waypoints':waypoints}})
  assert e['edges'][0]['EdgeParams']['waypoints']==waypoints and e['nodes']==d['nodes'] and e['edges'][1]==d['edges'][1]
  invalid=copy.deepcopy(d);invalid['nodes'][1]['ports'][0]['value_type']='Wrong'
  await call('diagram_code',{'document':invalid,'language':'python'},True)
  await call('diagram_save',{'document':invalid,'path':'invalid.json'},True);assert not (root/'invalid.json').exists()
  await call('diagram_validate',{'document':d});await call('diagram_save',{'document':d,'path':'agent7.json'});opened=await call('diagram_open',{'path':'agent7.json'});assert opened==d
  for language,ext in [('python','py'),('r','R')]:
   value=await call('diagram_code',{'document':d,'language':language});(root/('agent7.'+ext)).write_text(value['code'],encoding='utf8')
  scope={};exec((root/'agent7.py').read_text(encoding='utf8'),scope);assert scope['diagram']==d
  for format in ['html','pptx','drawio']:
   await call('diagram_export',{'document':d,'path':'agent7.'+format,'format':format})
  imported=await call('diagram_import',{'path':'agent7.drawio','format':'drawio'});assert imported==d
  report={'sourceTask':'Three supplied typed technical services; one intentionally wrong type and one invalid edit, corrected using the returned native type refusal and discoverable port contract','transport':'Official MCP stdio; actual coding-agent-authored workflow, not an independent model trial','toolsAvailable':len(tools.tools),'toolsUsed':len(set(c['operation'] for c in calls)),'calls':len(calls),'expectedRefusals':sum(c['error'] for c in calls),'unexpectedFailures':0,'exactCompanionsAndGeometry':True,'exactPythonReconstruction':True,'saveReopen':True,'tokens':None,'overallAuthoringTime':None,'operations':calls}
  (root/'AGENT7-VERIFIED.json').write_text(json.dumps(report,indent=2),encoding='utf8');print(json.dumps(report))
if __name__=='__main__':asyncio.run(main())
