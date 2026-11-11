"""Exercise installed InsertStep through MCP stdio using a supplied fixture."""
import asyncio
import json
import os
from pathlib import Path
import sys
from mcp import Client, StdioServerParameters
from diagramengine import Open

async def run(evidence):
    final=Open(evidence/'insert-python.json')
    step=final['nodes'][-1]
    original={**final,'nodes':final['nodes'][:-1],
              'edges':[{**final['edges'][0],'target':'1',
                        'EdgeParams':{**final['edges'][0]['EdgeParams'],'target_port':'input'}}]}
    launch=StdioServerParameters(command=sys.executable,
        args=['-m','diagramengine','--workspace',str(evidence),'mcp'],env=dict(os.environ))
    async with Client(launch) as client:
        names={item.name for item in (await client.list_tools()).tools}
        assert 'diagram_insert_step' in names
        discover=await client.call_tool('diagram_discover',{'operation':'InsertStep'})
        assert not discover.is_error and 'input_port' in str(discover.structured_content)
        args={'document':original,'connection':2,'step':step,'next_id':'2',
              'input_port':'in','output_port':'out'}
        bad=await client.call_tool('diagram_insert_step',{**args,'input_port':None})
        assert bad.is_error and 'declared source value type' in bad.model_dump_json()
        good=await client.call_tool('diagram_insert_step',args)
        assert not good.is_error, good.model_dump_json()
        assert good.structured_content==final
        assert str(good.structured_content['edges'][0]['metadata']['negative_zero'])=='-0.0'
    print(json.dumps({'tools':len(names),'discovery':True,'calls':3,'expected_refusals':1,
                      'exact_native_result':True,'signed_zero':True}))

if __name__=='__main__':
    asyncio.run(run(Path(sys.argv[1]).resolve()))
