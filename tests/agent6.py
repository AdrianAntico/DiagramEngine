"""Real official MCP client workflow; no model simulation or persistent agent state."""
import asyncio,json,sys,os
from pathlib import Path
from mcp import Client,StdioServerParameters
from diagramengine import Open

def native(result):
    if result.is_error:raise AssertionError(result.model_dump_json())
    if not isinstance(result.structured_content,dict):raise AssertionError('Missing structured native output')
    return result.structured_content

async def main():
    root=Path(sys.argv[1]).resolve();root.mkdir(exist_ok=True)
    env=dict(os.environ)
    transport=StdioServerParameters(command=sys.executable,args=['-m','diagramengine','--workspace',str(root),'mcp'],env=env)
    async with Client(transport) as client:
        tools=await client.list_tools();assert len(tools.tools)==24
        node_schema=next(t.input_schema for t in tools.tools if t.name=='diagram_node')
        assert 'NodeContentParams' in node_schema['properties'] and '$defs' in node_schema and node_schema['additionalProperties'] is False
        call=lambda name,args:client.call_tool(name,args)
        a=native(await call('diagram_node',{'id':1,'label':'Prepared observation','NodeContentParams':{'kind':'erd-entity','details':'PK observation_id\nquantity: supplied string'},'metadata':{'ulp':1.0000000000000002}}))
        b=native(await call('diagram_node',{'id':'1','label':'Review service','NodeContentParams':{'kind':'service','details':'Explicit relationship'}}))
        e=native(await call('diagram_edge',{'id':'supplied','source':1,'target':'1','label':'Supplied dependency'}))
        d=native(await call('diagram_create',{'nodes':[a,b],'edges':[e],'id':'agent-6','title':'Agent-authored supplied diagram','LayoutParams':{'algorithm':'elk-layered'},'metadata':{'scope':'Illustrative supplied structure'}}))
        before=json.loads(json.dumps(d));d=native(await call('diagram_arrange',{'document':d}));assert d['nodes'][0]['metadata']['ulp']==before['nodes'][0]['metadata']['ulp']
        target=native(await call('diagram_inspect',{'document':d,'target':1}));assert target['id']==1
        d2=native(await call('diagram_update',{'document':d,'target':1,'NodeContentParams':{'kind':'erd-entity','details':'PK exact_supplied_id'}}));assert d2['nodes'][0]['NodeParams']==d['nodes'][0]['NodeParams'];assert d2['nodes'][1]==d['nodes'][1]
        check=native(await call('diagram_validate',{'document':d2}));assert check['valid'] and check['nodes']==2
        native(await call('diagram_save',{'document':d2,'path':'agent-native.json'}));reopened=native(await call('diagram_open',{'path':'agent-native.json'}));assert reopened==d2
        for language in ['python','r']:
            value=native(await call('diagram_code',{'document':reopened,'language':language}));(root/('agent-code.'+('py' if language=='python' else 'R'))).write_text(value['code'],encoding='utf8')
        for format in ['html','pptx','drawio']:
            native(await call('diagram_export',{'document':reopened,'path':'agent-output.'+format,'format':format}))
        imported=native(await call('diagram_import',{'path':'agent-output.drawio','format':'drawio'}));assert imported==reopened
        for path in ['../escape.json',str(root/'absolute.json')]:
            refused=await call('diagram_save',{'document':d2,'path':path});assert refused.is_error
        bad=await call('diagram_node',{'id':True});assert bad.is_error
        bad=await call('diagram_node',{'id':'bad','widht':400});assert bad.is_error
        bad=await call('diagram_node',{'id':'bad','NodeParams':{'width':'400'}});assert bad.is_error
        bad=await call('diagram_node',{'id':'bad','NodeParams':{'widht':400}});assert bad.is_error
        report={'transport':'actual official MCP stdio client/server','tools':len(tools.tools),'structuredResults':True,'typedIds':True,'binary64':True,'targetedGeometryPreserved':True,'companionUntouched':True,'saveReopenExact':True,'powerpointAndHTML':True,'interchangeExact':True,'pathEscapesRefuse':True,'strictNumericRefusal':True}
        (root/'AGENT-VERIFIED.json').write_text(json.dumps(report,indent=2),encoding='utf8');print(json.dumps(report))
if __name__=='__main__':asyncio.run(main())
