"""Native geometry and gradient configuration over the installed MCP stdio adapter."""

import asyncio
from math import copysign
import os
import sys

import pytest


def test_native_arrays_remain_typed_in_actual_mcp_stdio(tmp_path, capfd):
    pytest.importorskip("mcp")
    from mcp import Client, StdioServerParameters
    from mcp.client.stdio import stdio_client

    async def verify():
        server = StdioServerParameters(command=sys.executable, args=[
            "-m", "diagramengine", "--workspace", str(tmp_path), "mcp",
        ], env=dict(os.environ))
        async with Client(stdio_client(server, errlog=sys.stderr), read_timeout_seconds=30) as client:
            async def call(name, args, error=None):
                response = await client.call_tool(name, args)
                if error is not None:
                    assert response.is_error, response.model_dump_json()
                    assert any(error in getattr(item, "text", "") for item in response.content), response.model_dump_json()
                    return
                assert not response.is_error, response.model_dump_json()
                assert isinstance(response.structured_content, dict)
                return response.structured_content

            stable = await call("diagram_node", {"id": "1", "NodeStyleParams": {"fill": "#162332"}})
            assert stable["NodeStyleParams"]["fill_stops"] == []
            vertices = [[-0.0, 0.2], [1, 0], [0.85, 1]]
            stops = [[0, "#08192F", -0.0], [0.35000000000000003, "#327DF0", 0.8], [1, "#9EF5EA", 1]]
            path = "M 0 0 L 1 0 L 1 1 L 0 1 Z"
            polygon = await call("diagram_node", {
                "id": 1, "NodeParams": {"shape": "polygon", "vertices": vertices, "clip_path": path},
                "NodeStyleParams": {"fill_kind": "radial", "fill_stops": stops, "pattern_path": path, "mask_path": path},
            })
            assert polygon["NodeParams"]["vertices"] == vertices
            assert polygon["NodeParams"]["clip_path"] == path
            assert polygon["NodeStyleParams"]["fill_stops"] == stops
            assert polygon["NodeStyleParams"]["pattern_path"] == polygon["NodeStyleParams"]["mask_path"] == path
            assert copysign(1, polygon["NodeParams"]["vertices"][0][0]) == -1
            assert copysign(1, polygon["NodeStyleParams"]["fill_stops"][0][2]) == -1
            vector = await call("diagram_node", {"id": "vector", "NodeParams": {"shape": "path", "path": path}})
            assert vector["NodeParams"]["path"] == path

            tools = {item.name: item.input_schema for item in (await client.list_tools()).tools}
            schema = tools["diagram_node"]["$defs"]["NodeStyleParamsInput"]["properties"]["fill_stops"]
            assert schema["type"] == "array"
            row = schema["items"]
            assert row["minItems"] == row["maxItems"] == 3 and row["prefixItems"][1]["type"] == "string"
            for slot in [0, 2]:
                assert all(part["minimum"] == 0 and part["maximum"] == 1 for part in row["prefixItems"][slot]["anyOf"])
            vertices_schema = tools["diagram_node"]["$defs"]["NodeParamsInput"]["properties"]["vertices"]
            assert all(part["minimum"] == 0 and part["maximum"] == 1
                       for part in vertices_schema["items"]["items"]["anyOf"])
            waypoints_schema = tools["diagram_edge"]["$defs"]["EdgeParamsInput"]["properties"]["waypoints"]
            assert all(part["minimum"] == -1000000 and part["maximum"] == 1000000
                       for part in waypoints_schema["items"]["items"]["anyOf"])
            waypoints = [[-0.0, 1.0000000000000002], [30, -1000000]]
            edge = await call("diagram_edge", {
                "id": "declared", "source": 1, "target": "1", "EdgeParams": {"waypoints": waypoints},
            })
            assert edge["EdgeParams"]["waypoints"] == waypoints
            assert copysign(1, edge["EdgeParams"]["waypoints"][0][0]) == -1
            document = await call("diagram_create", {"id": "typed-paint", "nodes": [polygon, stable], "edges": [edge]})
            solid = await call("diagram_update", {
                "document": document, "target": 1, "NodeStyleParams": {"fill": "#102837", "fill_stops": []},
            })
            assert solid["nodes"][0]["NodeStyleParams"]["fill_stops"] == []
            assert solid["nodes"][0]["NodeParams"] == document["nodes"][0]["NodeParams"]
            assert solid["nodes"][1] == document["nodes"][1] and solid["edges"] == document["edges"]
            themed = await call("diagram_restyle", {
                "document": solid, "design": {"node_style": {"fill_kind": "linear", "fill_stops": stops}},
                "preserve_nodes": ["1"],
            })
            assert themed["nodes"][0]["NodeStyleParams"]["fill_stops"] == stops
            assert themed["nodes"][1] == document["nodes"][1] and themed["edges"] == document["edges"]
            await call("diagram_save", {"document": themed, "path": "verified.json"})
            opened = await call("diagram_open", {"path": "verified.json"})
            assert opened == themed and copysign(1, opened["nodes"][0]["NodeStyleParams"]["fill_stops"][0][2]) == -1

            invalid = [
                ([[0, "#08192F"], stops[-1]], "Invalid tool arguments"),
                ([[False, "#08192F", 0], stops[-1]], "Invalid tool arguments"),
                ([[0, "#08192F", 1.1], stops[-1]], "Invalid tool arguments"),
                ([stops[0], stops[0], stops[-1]], "Invalid stops value"),
                ([[0, "crimson", 0], stops[-1]], "Invalid stops value"),
                ([stops[0]], "Invalid stops value"),
            ]
            for array, error in invalid:
                await call("diagram_node", {"id": 2, "NodeStyleParams": {"fill_stops": array}}, error)
            await call("diagram_node", {
                "id": 2, "NodeParams": {"shape": "polygon", "vertices": [[0, 0], [1.1, 0], [0, 1]]},
            }, "Invalid tool arguments")
            await call("diagram_edge", {
                "id": "wider", "source": 1, "target": "1", "EdgeParams": {"waypoints": [[1000001, 0]]},
            }, "Invalid tool arguments")

    asyncio.run(verify())
    log = capfd.readouterr().err
    assert "PydanticSerializationUnexpectedValue" not in log, log
    assert "Pydantic serializer warnings" not in log, log
