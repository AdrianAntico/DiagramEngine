"""Authenticate the optional server version over the official MCP stdio transport."""
import asyncio
import os
import sys
from importlib.metadata import version
from pathlib import Path

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def main():
    workspace = Path(sys.argv[1]).resolve(strict=True)
    parameters = StdioServerParameters(
        command=sys.executable,
        args=["-m", "diagramengine", "--workspace", str(workspace), "mcp"],
        env=dict(os.environ),
    )
    async with stdio_client(parameters) as (reader, writer):
        async with ClientSession(reader, writer) as session:
            response = await session.initialize()
            assert response.server_info.name == "DiagramEngine"
            assert response.server_info.version == version("diagramengine")
            print(response.server_info.model_dump_json())


if __name__ == "__main__":
    asyncio.run(main())
