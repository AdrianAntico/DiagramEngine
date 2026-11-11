"""Check installed process editing over official MCP stdio."""
import asyncio
import json
import os
from pathlib import Path
import sys
from mcp import Client, StdioServerParameters
from diagramengine import Open

async def main(root):
    d=Open(root/'linear.json')
    expected=Open(root/'reconnected.json')
    cfg=StdioServerParameters(command=sys.executable,
        args=['-m','diagramengine','--workspace',str(root),'mcp'],env=dict(os.environ))
    async with Client(cfg) as client:
        names={entry.name for entry in (await client.list_tools()).tools}
        assert 'diagram_remove_step' in names
        discover=await client.call_tool('diagram_discover',{'operation':'RemoveStep'})
        assert not discover.is_error and 'node_id' in str(discover.structured_content)
        bad=await client.call_tool('diagram_remove_step',{'document':d,'node_id':1})
        assert bad.is_error and 'exactly one' in bad.model_dump_json()
        good=await client.call_tool('diagram_remove_step',{'document':d,'node_id':'1'})
        assert not good.is_error and good.structured_content==expected
        assert str(good.structured_content['edges'][0]['metadata']['zero'])=='-0.0'
    print(json.dumps({'available':len(names),'calls':3,'expectedRefusals':1,'exact':True}))

if __name__=='__main__':
    asyncio.run(main(Path(sys.argv[1]).resolve()))
