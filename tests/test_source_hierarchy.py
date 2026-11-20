import asyncio
import json
import os
import subprocess
import sys

import pytest

import diagramengine as de


def fixture():
    return de.Diagram(
        [
            de.Node("left", "Inputs", de.NodeParams(shape="group", x=0, y=0, width=440, height=250)),
            de.Node("right", "Output", de.NodeParams(shape="group", x=600, y=0, width=440, height=250)),
            de.Node(1, "Measure", de.NodeParams(parent="left"), metadata={"value": -0.0}),
            de.Node("1", "Stage", de.NodeParams(parent="left")),
            de.Node("check", "Validate", de.NodeParams(parent="right")),
            de.Node("final", "Publish", de.NodeParams(parent="right")),
        ],
        [de.Edge("first", 1, "1"), de.Edge("interface", "1", "check"), de.Edge("done", "check", "final")],
        id="typed-source", title="Survey review",
    )


def test_source_index_and_workspaces_preserve_typed_relationships(tmp_path):
    source = fixture()
    index = de.SourceIndex(source)
    assert {entity["id"] for entity in index["entities"]} == {node["id"] for node in source["nodes"]}
    relations = {edge["id"]: edge for edge in index["relationships"]}
    assert relations["first"]["source"] == 1 and relations["first"]["target"] == "1"
    assert relations["interface"]["source"] == "1" and relations["interface"]["target"] == "check"
    options = de.SourceDecompositionParams(strategy="authored", max_leaf_nodes=3, max_depth=4)
    plan = de.DecomposeSource(source, options)
    assert plan["sourceFingerprint"] == index["sourceFingerprint"]
    root = de.SourceWorkspace(source, plan)
    assert root["component"] == plan["root"]["id"]
    assert {edge["id"] for edge in root["document"]["edges"]} == set(relations)
    component = plan["root"]["children"][0]
    while component["children"]:
        component = component["children"][0]
    leaf = de.SourceWorkspace(source, plan, component["id"])
    assert leaf["component"] == component["id"]
    assert leaf["document"]["nodes"]
    reviewed_node = leaf["document"]["nodes"][-1]
    new_style = de.NodeStyleParams(**{**reviewed_node["NodeStyleParams"], "border_color": "#506C76"})
    reviewed = {**leaf, "document": de.Update(leaf["document"], reviewed_node["id"], NodeStyleParams=new_style)}
    book = de.ComposeSourcePublication(source, plan, workspaces=[reviewed])
    assert not de.CompareRevisions(book["pages"][-1], source)
    assert any(node["id"] == reviewed_node["id"] and node["NodeStyleParams"]["border_color"] == "#506C76"
               for page in book["pages"][:-1] for node in page["nodes"])
    output = tmp_path / "technical-source.diagram.json"
    de.Save(book, output)
    assert de.Open(output) == book
    incoming = de.Update(source, "final", label="Publish approved source")
    with pytest.raises(ValueError, match="Source hierarchy does not match"):
        de.SourceWorkspace(incoming, plan)
    refreshed = de.ComposeSourcePublication(incoming, de.DecomposeSource(incoming, options), previous=output)
    assert not de.CompareRevisions(refreshed["pages"][-1], incoming)


def test_plan_and_review_can_pass_through_workspace_cli(tmp_path):
    source = fixture()
    de.Save(source, tmp_path / "source.json")

    def command(*parts):
        return json.loads(subprocess.run(
            [sys.executable, "-m", "diagramengine", "--workspace", str(tmp_path), *parts],
            check=True, capture_output=True, text=True,
        ).stdout)

    index = command("source-index", "source.json")
    assert index == de.SourceIndex(source)
    result = command("decompose-source", "source.json", "plan.json", "--strategy", "authored",
                     "--max-leaf-nodes", "3")
    plan = json.loads((tmp_path / "plan.json").read_text("utf-8"))
    assert result["status"] == plan["status"]
    component = plan["root"]["children"][0]
    while component["children"]:
        component = component["children"][0]
    workspace = command("source-workspace", "source.json", "plan.json", "local.json",
                        "--component", component["id"], "--receipt", "receipt.json")
    receipt = json.loads((tmp_path / "receipt.json").read_text("utf-8"))
    assert all(workspace[name] == receipt[name] for name in receipt)
    assert de.Open(tmp_path / "local.json") == de.SourceWorkspace(source, plan, component["id"])["document"]
    composed = command("compose-source-publication", "source.json", "plan.json", "book.json",
                       "--review", "receipt.json", "local.json")
    book = de.Open(tmp_path / "book.json")
    assert composed["pages"] == len(book["pages"])
    assert not de.CompareRevisions(book["pages"][-1], source)


def test_installed_mcp_discovers_and_runs_source_hierarchy(tmp_path):
    mcp = pytest.importorskip("mcp")
    from mcp.client.stdio import stdio_client

    source = fixture()
    de.Save(source, tmp_path / "source.json")

    async def run():
        params = mcp.StdioServerParameters(
            command=sys.executable,
            args=["-m", "diagramengine", "--workspace", str(tmp_path), "mcp"],
            env=dict(os.environ),
        )
        async with mcp.Client(stdio_client(params, errlog=sys.stderr), read_timeout_seconds=30) as client:
            async def call(name, **args):
                result = await client.call_tool(name, args)
                assert not result.is_error, (name, result.content)
                return result.structured_content

            catalog = {tool.name: tool for tool in (await client.list_tools()).tools}
            assert "max_leaf_nodes" in json.dumps(catalog["diagram_decompose_source"].input_schema)
            index = await call("diagram_source_index", document=source)
            plan = await call("diagram_decompose_source", document=source, options={"strategy": "whole"})
            assert index["sourceFingerprint"] == plan["sourceFingerprint"]
            scoped = await call("diagram_source_workspace", document=source, plan=plan)
            assert scoped["component"] == plan["root"]["id"]
            book = await call("diagram_compose_source_publication", document=source, plan=plan)
            assert not de.CompareRevisions(book["pages"][-1], source)
            authored = await call("diagram_decompose_source", document="source.json",
                                  options={"strategy": "authored", "max_leaf_nodes": 3}, output="plan.json")
            on_disk = json.loads((tmp_path / authored["output"]).read_text("utf-8"))
            child = on_disk["root"]["children"][0]
            while child["children"]:
                child = child["children"][0]
            local = await call("diagram_source_workspace", document="source.json", plan="plan.json",
                               component=child["id"], output="local.json")
            assert local["document"] == "local.json"
            assert de.Open(tmp_path / "local.json")["nodes"]
            result = await call("diagram_compose_source_publication", document="source.json", plan="plan.json",
                                workspaces=[local], output="book.json")
            saved = de.Open(tmp_path / result["output"])
            assert not de.CompareRevisions(saved["pages"][-1], source)

    asyncio.run(run())


def test_discovery_and_bounds():
    names = {"SourceIndex", "SourceDecompositionParams", "DecomposeSource", "SourceWorkspace",
             "ComposeSourcePublication"}
    assert names <= set(de.Discover())
    source = fixture()
    with pytest.raises(ValueError, match="named SourceDecompositionParams"):
        de.DecomposeSource(source, {"max_leaf_nodes": 4})
    for settings in (de.SourceDecompositionParams("unsupported"),
                     de.SourceDecompositionParams(max_leaf_nodes=1),
                     de.SourceDecompositionParams(max_depth=9)):
        with pytest.raises(ValueError):
            de.DecomposeSource(source, settings)
