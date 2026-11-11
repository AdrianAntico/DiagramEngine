"""Installed MCP discovery and the new operations through actual stdio."""
import asyncio
import json
import os
from pathlib import Path
import sys
from diagramengine import Open
from mcp import Client, StdioServerParameters

async def main(root):
    before=Open(root/'sequence.json')
    expected=Open(root/'reordered.json')
    cfg=StdioServerParameters(command=sys.executable,args=['-m','diagramengine','--workspace',str(root),'mcp'],
                              env=dict(os.environ))
    async with Client(cfg) as client:
        discovered=await client.call_tool('diagram_discover',{'operation':'ReorderStep'})
        assert not discovered.is_error and 'direction' in str(discovered.structured_content)
        result=await client.call_tool('diagram_reorder_step',{'document':before,'node_id':'approve','direction':'earlier'})
        assert not result.is_error and result.structured_content==expected
        assert str(result.structured_content['edges'][0]['metadata']['zero'])=='-0.0'
        template=await client.call_tool('diagram_template',{'name':'pipeline','title':'Evidence pipeline','ThemeParams':{'mode':'ink'}})
        assert not template.is_error and template.structured_content==Open(root/'pipeline.json')
    print(json.dumps({'calls':3,'exact':True,'signedZero':True}))

if __name__=='__main__':
    asyncio.run(main(Path(sys.argv[1]).resolve()))
