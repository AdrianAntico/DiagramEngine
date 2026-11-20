"""Guarded native channel proposals through the installed public interfaces."""

import asyncio
from copy import deepcopy
from math import copysign
import os
import sys

import pytest
from diagramengine import Diagram, Discover, Edge, EdgeParams, Node, NodeParams, Open, Port, ReviewRoutes, Save, SeparateChannels, Update


def channel_fixture():
    nodes = [
        Node("hub", "Fan out", NodeParams=NodeParams(x=0, y=200, width=120, height=80),
             ports=[Port("channel-1", side="right", offset=0.3, direction="output")]),
        Node("upper", "Upper", NodeParams=NodeParams(x=600, y=0, width=120, height=80)),
        Node("middle", "Middle", NodeParams=NodeParams(x=600, y=200, width=120, height=80)),
        Node("lower", "Lower", NodeParams=NodeParams(x=600, y=400, width=120, height=80)),
    ]
    edges = [
        Edge(1, "hub", "upper", EdgeParams=EdgeParams(routing="orthogonal")),
        Edge("reserved", "hub", "middle", EdgeParams=EdgeParams(routing="orthogonal", source_port="channel-1")),
        Edge("1", "hub", "lower", EdgeParams=EdgeParams(routing="orthogonal"),
             metadata={"signed": -0.0, "precise": 1.0000000000000002}),
    ]
    return Diagram(nodes, edges, id="channel-witness")


def test_channel_proposal_is_targeted_exact_and_measurably_better(tmp_path):
    original = channel_fixture()
    untouched = deepcopy(original)
    prior = ReviewRoutes(original)
    result = SeparateChannels(original, [1, "1"])
    assert result["status"] == "improved"
    assert result["before"]["sharedPairs"] == 1 and result["after"]["sharedPairs"] == 0
    assert result["before"]["sharedInk"] == 256 and result["after"]["sharedInk"] == 0
    for key in ("crossingPairs", "crossingPoints", "obstacleContacts", "unrelatedSharedPairs"):
        assert result["after"][key] <= result["before"][key]
    improved = result["document"]
    assert improved["edges"][1] == untouched["edges"][1]
    assert ReviewRoutes(improved)["routes"][1] == prior["routes"][1]
    assert improved["nodes"][0]["ports"][0] == untouched["nodes"][0]["ports"][0]
    assert len(result["attachments"]) == 4
    assert {(attachment["id"], attachment["end"]) for attachment in result["attachments"]} == {
        (1, "source"), ("1", "source"), (1, "target"), ("1", "target"),
    }
    assert len({port["id"] for port in improved["nodes"][0]["ports"]}) == 3
    assert len({port["offset"] for port in improved["nodes"][0]["ports"]}) == 3
    assert all(0.2 < port["offset"] < 0.8 for port in improved["nodes"][0]["ports"][1:])
    restored = deepcopy(improved)
    for node, prior_node in zip(restored["nodes"], untouched["nodes"]):
        node["ports"] = prior_node["ports"]
    for edge, prior_edge in zip(restored["edges"], untouched["edges"]):
        for field in ("source_port", "target_port"):
            edge["EdgeParams"][field] = prior_edge["EdgeParams"][field]
    assert restored == original == untouched
    assert copysign(1, improved["edges"][2]["metadata"]["signed"]) == -1
    assert improved["edges"][2]["metadata"]["precise"] == 1.0000000000000002
    path = tmp_path / "separated.diagram.json"
    Save(improved, path)
    assert Open(path) == improved
    repeat = SeparateChannels(path, ["1", 1])
    assert repeat["status"] == "unchanged" and not repeat["attachments"]
    assert repeat["document"] == improved and repeat["before"] == repeat["after"]
    assert SeparateChannels(original, ["1", 1]) == result
    assert "SeparateChannels" in Discover()


def test_channel_scope_refuses_unsupported_and_protected_edits():
    document = channel_fixture()
    before = deepcopy(document)
    for ids in ([1, 1], ["missing"], [[1]], []):
        with pytest.raises(ValueError, match="distinct known connection identities"):
            SeparateChannels(document, ids)
    authored = Update(document, target=1, kind="edge",
                      EdgeParams=EdgeParams(routing="orthogonal", waypoints=[[260, 180]]))
    with pytest.raises(ValueError, match="authored waypoints"):
        SeparateChannels(authored, [1])
    curved = Update(document, target=1, kind="edge", EdgeParams=EdgeParams(routing="curve"))
    with pytest.raises(ValueError, match="requires at most .* orthogonal connections"):
        SeparateChannels(curved, ["1"])
    for layer in ({"visible": True, "locked": True}, {"visible": False, "locked": False}):
        protected = Update(document, metadata={"diagramStudioLayers": [{"id": "base", "name": "Base", **layer}]})
        with pytest.raises(ValueError, match="Show and unlock"):
            SeparateChannels(protected, [1])
    unsupported = Update(document, target="upper", NodeParams=NodeParams(shape="ellipse"))
    with pytest.raises(ValueError, match="rectangles and rounded rectangles"):
        SeparateChannels(unsupported, [1])
    assert document == before


def test_local_side_search_shortens_reciprocal_returns():
    # The return edges compete for the same aisles as forward connections.
    positions = [(0, 0), (530, 0), (260, 40), (790, 60), (260, 130), (530, 115)]
    nodes = [
        Node(label.upper(), label, NodeParams=NodeParams(
            x=x, y=y, width=196, height=86 if label in "df" else 55,
        ))
        for label, (x, y) in zip("abcdef", positions)
    ]
    pairs = ["ab", "ac", "ad", "ae", "af", "bd", "cd", "da", "ea", "ed", "ef", "fa", "fd", "fe"]
    edges = [
        Edge(pair, pair[0].upper(), pair[1].upper(), EdgeParams=EdgeParams(routing="orthogonal"))
        for pair in pairs
    ]
    original = Diagram(nodes, edges, id="reciprocal-routes")
    proposal = SeparateChannels(original, pairs)
    before, after = proposal["before"], proposal["after"]

    assert proposal["status"] == "improved"
    assert before["sharedPairs"] == 8 and after["sharedPairs"] == 1
    assert after["crossingPairs"] <= 3 and after["obstacleContacts"] == 0
    assert after["wireLength"] < before["wireLength"] * 0.8
    assert proposal["document"]["metadata"] == original["metadata"]
    assert [node["NodeParams"] for node in proposal["document"]["nodes"]] == [
        node["NodeParams"] for node in original["nodes"]
    ]
    assert [(edge["id"], edge["source"], edge["target"]) for edge in proposal["document"]["edges"]] == [
        (edge["id"], edge["source"], edge["target"]) for edge in original["edges"]
    ]


def test_channel_proposal_through_actual_mcp_stdio(tmp_path):
    pytest.importorskip("mcp")
    from mcp import Client, StdioServerParameters
    from mcp.client.stdio import stdio_client

    async def verify():
        params = StdioServerParameters(command=sys.executable, args=[
            "-m", "diagramengine", "--workspace", str(tmp_path), "mcp",
        ], env=dict(os.environ))
        async with Client(stdio_client(params, errlog=sys.stderr), read_timeout_seconds=30) as client:
            tools = {item.name: item.input_schema for item in (await client.list_tools()).tools}
            assert "ids" in tools["diagram_separate_channels"]["required"]
            document = channel_fixture()
            args = {"document": document, "ids": [1, "1"]}
            reply = await client.call_tool("diagram_separate_channels", args)
            assert not reply.is_error, reply.model_dump_json()
            assert reply.structured_content == SeparateChannels(document, [1, "1"])
            assert copysign(1, reply.structured_content["document"]["edges"][2]["metadata"]["signed"]) == -1
            stale = await client.call_tool("diagram_separate_channels", {**args, "ids": [1, 1]})
            assert stale.is_error and "distinct known connection identities" in stale.content[0].text

    asyncio.run(verify())
