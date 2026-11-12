"""MCP uses the existing atomic native Update operation."""
import asyncio
import math
import os
import sys
from pathlib import Path
from diagramengine import Open
from mcp import Client, StdioServerParameters

async def check(root):
    original=Open(root/"branch-original.json")
    expected=Open(root/"branch-planned.json")
    cfg=StdioServerParameters(command=sys.executable,
        args=["-m","diagramengine","--workspace",str(root),"mcp"],env=dict(os.environ))
    async with Client(cfg) as client:
        original_ids={edge["id"] for edge in original["edges"]}
        expected_ids={edge["id"] for edge in expected["edges"]}
        args={"document":original,
              "edges":[edge for edge in expected["edges"] if edge["id"] not in original_ids],
              "remove_edges":[edge["id"] for edge in original["edges"] if edge["id"] not in expected_ids]}
        applied=await client.call_tool("diagram_update",args)
        assert not applied.is_error and applied.structured_content==expected
        assert math.copysign(1,applied.structured_content["metadata"]["signed"])==-1
        refused=await client.call_tool("diagram_update",{**args,"remove_edges":[]})
        assert refused.is_error and "capacity" in str(refused.content).lower()
    print("MCP applied the exact typed branch and refused a capacity violation.")

if __name__=="__main__":
    asyncio.run(check(Path(sys.argv[1]).resolve()))
