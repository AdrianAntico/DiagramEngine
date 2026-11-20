import asyncio
from copy import deepcopy
from math import copysign
import os
import sys

import pytest

from diagramengine import (
    Diagram, Discover, Edge, EdgeParams, EditorParams, FitContainers,
    LayoutParams, Node, NodeParams, Open, Port, Save, Update,
)


def containers():
    nodes = [
        Node(1, "Outer", NodeParams(x=100, y=60, width=700, height=520, shape="group")),
        Node("inner", "Inner", NodeParams(x=45, y=80, width=350, height=230, parent=1, shape="group")),
        Node("a", "A", NodeParams(x=15, y=35, width=120, height=60, parent="inner"),
             ports=[Port("out", side="right")], metadata={"signed": -0.0, "precise": 1.0000000000000002}),
        Node(2, "B", NodeParams(x=335, y=125, width=150, height=80, parent=1)),
        Node("1", "Other", NodeParams(x=900, y=120, width=500, height=360, shape="group")),
        Node("c", "C", NodeParams(x=20, y=70, width=120, height=60, parent="1")),
    ]
    return Diagram(nodes, [
        Edge(1, "a", 2, EdgeParams=EdgeParams(
            source_port="out", routing="orthogonal", waypoints=[[310.25, 211.5]],
        )),
    ], LayoutParams=LayoutParams(padding=20, header=42), id="fit-native-containers")


def world_positions(document):
    index = {node["id"]: node["NodeParams"] for node in document["nodes"]}
    values = {}
    for id, geometry in index.items():
        if geometry["shape"] == "group":
            continue
        x, y = geometry["x"], geometry["y"]
        parent = geometry["parent"]
        while parent is not None:
            container = index[parent]
            x, y = x + container["x"], y + container["y"]
            parent = container["parent"]
        values[id] = (x, y)
    return values


def test_fit_reuses_group_geometry_and_retains_leaf_positions(tmp_path):
    document = containers()
    prior = deepcopy(document)
    targeted = FitContainers(document, [1])
    assert targeted["nodes"][0]["NodeParams"]["width"] == 505
    assert targeted["nodes"][0]["NodeParams"]["height"] == 330
    assert targeted["nodes"][1:] == document["nodes"][1:]

    fitted = FitContainers(document)
    nested = fitted["nodes"][1]["NodeParams"]
    assert (nested["x"], nested["y"], nested["width"], nested["height"]) == (40, 62, 160, 142)
    assert world_positions(fitted) == world_positions(document)
    assert fitted["edges"] == document["edges"]
    assert fitted["nodes"][2]["ports"] == document["nodes"][2]["ports"]
    assert copysign(1, fitted["nodes"][2]["metadata"]["signed"]) == -1
    assert fitted["nodes"][2]["metadata"]["precise"] == 1.0000000000000002
    assert document == prior
    assert "FitContainers" in Discover("FitContainers")
    assert FitContainers(fitted) == fitted
    path = tmp_path / "fitted.diagram.json"
    Save(fitted, path)
    assert Open(path) == fitted


@pytest.mark.parametrize(("ids", "message"), [
    ("1", "explicit sequence"),
    ([True], "typed group identities"),
    ([], "distinct node identities"),
    ([1, 1], "distinct node identities"),
    (["missing"], "Unknown selected node"),
    (["a"], "requires group nodes"),
    ([1, "inner"], "Choose a group or its descendants"),
])
def test_invalid_group_selections_refuse(ids, message):
    with pytest.raises(ValueError, match=message):
        FitContainers(containers(), ids)


def test_fit_respects_native_edit_protection():
    original = containers()
    readonly = Update(original, EditorParams=EditorParams(editable=False))
    protected = Update(original, metadata={"diagramStudioLayers": [
        {"id": "base", "name": "Base", "visible": True, "locked": True},
    ]})
    with pytest.raises(ValueError, match="read-only"):
        FitContainers(readonly)
    with pytest.raises(ValueError, match="Show and unlock"):
        FitContainers(protected, ["1"])


def test_fit_reuses_the_native_operation_over_mcp(tmp_path):
    pytest.importorskip("mcp")
    from mcp import Client, StdioServerParameters
    from mcp.client.stdio import stdio_client

    async def verify():
        params = StdioServerParameters(command=sys.executable, args=[
            "-m", "diagramengine", "--workspace", str(tmp_path), "mcp",
        ], env=dict(os.environ))
        async with Client(stdio_client(params, errlog=sys.stderr)) as client:
            tool = next(item for item in (await client.list_tools()).tools if item.name == "diagram_fit_containers")
            assert "ids" in tool.input_schema["properties"]
            original = containers()
            target = [1, "1"]
            result = await client.call_tool(tool.name, {"document": original, "ids": target})
            assert not result.is_error, result.model_dump_json()
            assert result.structured_content == FitContainers(original, target)

    asyncio.run(verify())
