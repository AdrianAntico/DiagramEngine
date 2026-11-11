"""Exercise the new installed process operations over official MCP stdio."""
import asyncio
import json
import os
from pathlib import Path
import sys
from diagramengine import Open
from mcp import Client, StdioServerParameters

async def main(root):
    original=Open(root/'crowded.json')
    spaced=Open(root/'spaced.json')
    replaced=Open(root/'replaced.json')
    config=StdioServerParameters(command=sys.executable,
        args=['-m','diagramengine','--workspace',str(root),'mcp'],env=dict(os.environ))
    async with Client(config) as client:
        call=client.call_tool
        discovered=await call('diagram_discover',{'operation':'InsertStep'})
        assert not discovered.is_error and 'make_room' in str(discovered.structured_content)
        step=spaced['nodes'][-1]
        step['NodeParams']={**step['NodeParams'],'x':None,'y':None,'parent':None}
        inserted=await call('diagram_insert_step',dict(document=original,connection=2,step=step,
            next_id='audit-out',input_port='in',output_port='out',make_room=True))
        assert not inserted.is_error,inserted.model_dump_json()
        changed=await call('diagram_replace_shape',dict(document=inserted.structured_content,node_id='1',shape='diamond'))
        assert not changed.is_error,changed.model_dump_json()
        assert changed.structured_content==replaced
        assert str(changed.structured_content['edges'][0]['metadata']['zero'])=='-0.0'
    print(json.dumps({'calls':3,'exact':True,'typedIdentity':True,'signedZero':True}))

if __name__=='__main__':
    asyncio.run(main(Path(sys.argv[1]).resolve()))
