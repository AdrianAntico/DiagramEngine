"""Installed MCP transfer and catalog regression."""
import asyncio,json,os,sys
from pathlib import Path
from diagramengine import Open
from mcp import Client,StdioServerParameters

async def main(root):
    cfg=StdioServerParameters(command=sys.executable,args=['-m','diagramengine','--workspace',str(root),'mcp'],env=dict(os.environ))
    async with Client(cfg) as client:
        d=await client.call_tool('diagram_template',{'name':'cloud'})
        assert not d.is_error and d.structured_content==Open(root/'gallery'/'cloud.json')
        before=Open(root/'transfer-before.json')
        moved=await client.call_tool('diagram_move_step',{'document':before,'node_id':'review','connection':'flow-3'})
        assert not moved.is_error and moved.structured_content==Open(root/'transfer-after.json')
        assert str(moved.structured_content['nodes'][3]['metadata']['zero'])=='-0.0'
    print(json.dumps({'calls':2,'exact':True,'signedZero':True}))
if __name__=='__main__':
    asyncio.run(main(Path(sys.argv[1]).resolve()))
