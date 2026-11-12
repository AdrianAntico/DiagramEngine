
import asyncio,os,sys
from mcp import Client,StdioServerParameters
from resize_room import fixture
async def main():
 async with Client(StdioServerParameters(command=sys.executable,args=['-m','diagramengine','--workspace',sys.argv[1],'mcp'],env=dict(os.environ))) as client:
  d=fixture()
  result=await client.call_tool('diagram_resize_node',{'document':d,'node_id':1,'width':300,'height':90,'make_room':True})
  assert not result.is_error,result.model_dump_json()
  assert result.structured_content['nodes'][2]['NodeParams']['x']==380
  assert result.structured_content['edges']==d['edges']
  result=await client.call_tool('diagram_replace_shape',{'document':d,'node_id':1,'shape':'input-output'})
  assert not result.is_error,result.model_dump_json()
  assert result.structured_content['nodes'][1]['NodeParams']['shape']=='input-output'
  print('MCP resize, exact attachments and new stencil replacement verified')
asyncio.run(main())
