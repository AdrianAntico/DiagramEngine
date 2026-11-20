"""Exercise the installed MCP workflow on two frozen npm CLI lockfile releases."""
import asyncio
from hashlib import sha256
import json
import os
from pathlib import Path
import sys
from zipfile import ZipFile
from xml.etree import ElementTree as ET

from diagramengine import Code, CompareRevisions, Open
from mcp import Client, StdioServerParameters
from mcp.client.stdio import stdio_client

root = Path(sys.argv[1]).resolve(strict=True)
outputs = ("source.diagram.json", "designs", "refinement", "review", "delivery",
           "reconstruct.py", "reconstruct.R", "qualification.json")
if not root.is_dir() or any((root / item).exists() or (root / item).is_symlink() for item in outputs):
    raise ValueError("Use a fresh directory containing just the pinned input files")
scope = ["node_modules/minipass-fetch", "node_modules/minipass-pipeline"]
title = "npm CLI stream dependencies"


def fingerprint(document):
    return [(node["id"], node["metadata"]["package_location"]) for node in document["nodes"]], [
        (edge["id"], edge["source"], edge["target"], edge["EdgeParams"]["direction"], edge["metadata"])
        for edge in document["edges"]
    ]


async def run():
    server = StdioServerParameters(command=sys.executable, args=[
        "-m", "diagramengine", "--workspace", str(root), "mcp"], env=dict(os.environ))
    async with Client(stdio_client(server, errlog=sys.stderr)) as client:
        tools = {tool.name: tool.input_schema for tool in (await client.list_tools()).tools}
        assert "polish" in tools["diagram_explore_layouts"]["properties"]
        assert "package_paths" in tools["diagram_import_npm_lock"]["properties"]

        async def tool(name, **arguments):
            reply = await client.call_tool("diagram_" + name, arguments)
            if reply.is_error:
                raise AssertionError((name, reply.content))
            return reply.structured_content

        async def load(version):
            return Open(await tool("import_npm_lock", path=f"npm-{version}.json",
                                   package_paths=scope, title=title))

        base = await load("11.6.2")
        incoming = await load("11.6.4")
        assert fingerprint(base) == fingerprint(incoming)
        assert len(base["nodes"]) == len(base["edges"]) == 11
        assert base["metadata"]["npm_lock_source"]["sha256"] == sha256((root / "npm-11.6.2.json").read_bytes()).hexdigest()
        await tool("save", document=base, path="source.diagram.json")
        placed = Open(await tool("arrange", document=base))
        priority = [node["id"] for node in placed["nodes"] if node["metadata"]["role"] == "selected"]
        editorial = Open(await tool("restyle", document=placed, preserve_nodes=priority, design={
            "theme": {"mode":"executive", "background":"#eef4f8", "node_background":"#ffffff",
                      "foreground":"#152b43", "accent":"#39667d", "grid_color":"#c3d2de", "font_family":"Arial"},
            "node_style": {"fill":"#ffffff", "fill_end":"#e0eef1", "border_color":"#7fa4af",
                           "color":"#162e45", "font_size":15, "font_weight":650, "shadow":False},
        }))
        for edge in editorial["edges"]:
            style = dict(edge["EdgeStyleParams"])
            if style["dash"] == "solid":
                style["color"] = "#386886"
                editorial = Open(await tool("update", document=editorial, target=edge["id"], kind="edge",
                                            EdgeStyleParams=style))
        frame = {"width":1440, "height":900, "minimum_label_size":10, "channel":"chrome"}
        await tool("compare_previews", candidates={"Operations":placed, "Editorial":editorial},
                   output="designs", **frame)
        result = await tool("explore_layouts", document=editorial, output="refinement",
                            reflow=True, polish=True, include_png=True, **frame)
        entries = {entry["name"]: entry for entry in result["candidates"]}
        polish = entries.get("Text contrast")
        assert polish and polish["refinement"]["verified"], result["layoutSearch"]
        before = entries[polish["refinement"]["source"]]
        assert before["text"]["lowContrast"] > polish["text"]["lowContrast"] == 0
        assert before["renderedRoutes"] == polish["renderedRoutes"]
        placement = entries.get("Caption placement")
        assert placement and placement["refinement"]["verified"], result["layoutSearch"]
        assert placement["refinement"]["source"] == "Text contrast"
        assert polish["text"]["captionRouteConflicts"] == 1
        assert placement["text"]["captionRouteConflicts"] == 0
        name = result["layoutSearch"]["suggested"] or placement["name"]
        assert name == "Caption placement"
        chosen = entries[name]
        reviewed = Open(await tool("open", path="refinement/" + chosen["artifacts"]["native"]["path"]))
        assert fingerprint(reviewed) == fingerprint(base)
        assert [edge["EdgeStyleParams"]["color"] for edge in reviewed["edges"]] == [
            edge["EdgeStyleParams"]["color"] for edge in editorial["edges"]]
        refresh = await tool("reconcile_revisions", base=base, reviewed=reviewed, incoming=incoming)
        assert refresh["status"] == "ready", refresh.get("conflicts")
        latest = Open(refresh["document"])
        assert fingerprint(latest) == fingerprint(incoming)
        assert [(node["NodeParams"],node["NodeStyleParams"],node["ports"]) for node in latest["nodes"]] == [
                (node["NodeParams"],node["NodeStyleParams"],node["ports"]) for node in reviewed["nodes"]]
        assert latest["edges"] == reviewed["edges"]
        assert latest["ThemeParams"] == reviewed["ThemeParams"]
        assert latest["metadata"]["npm_lock_source"]["sha256"] == sha256((root / "npm-11.6.4.json").read_bytes()).hexdigest()
        witness = next(node for node in latest["nodes"] if node["metadata"]["package_location"] == scope[0])
        assert witness["metadata"]["locked_version"] == "5.0.0"
        preview = await tool("render_preview", document=latest, output="review", pdf=True, include_png=True, **frame)
        assert preview["text"]["lowContrast"] == preview["text"]["clipped"] == preview["text"]["covered"] == 0
        assert preview["text"]["captionRouteConflicts"] == 0
        image = await tool("inspect_preview", review="review")
        publication = await tool("export_reviewed", document=latest, review="review", output="delivery",
                                 expected_png_sha256=image["image"]["sourcePngSha256"])
        assert Open(root / "delivery/diagram.diagram.json") == latest
        archive = root / "delivery/diagram.pptx"
        with ZipFile(archive) as deck:
            slide = ET.fromstring(deck.read("ppt/slides/slide1.xml"))
            for field in ("stCxn", "endCxn"):
                assert len(slide.findall(".//{*}" + field)) == 11
            assert not slide.findall(".//{*}pic")
            assert Open(json.loads(ET.fromstring(deck.read("customXml/item1.xml")).text)["document"]) == latest
        (root / "reconstruct.py").write_text(Code(latest) + "\n", encoding="utf-8")
        (root / "reconstruct.R").write_text(Code(latest, "r") + "\n", encoding="utf-8")
        receipt = {"choice":name, "textBefore":before["text"], "textAfter":polish["text"],
                   "routeBefore":before["renderedRoutes"], "routeAfter":polish["renderedRoutes"],
                   "relationships":len(latest["edges"]), "sourceChanges":CompareRevisions(reviewed,latest),
                   "version":witness["metadata"]["locked_version"], "placement":placement["text"], "publication":publication,
                   "finalReadBack":preview["text"]}
        (root / "qualification.json").write_text(json.dumps(receipt,indent=2),encoding="utf-8")
        print(json.dumps({key:receipt[key] for key in ("choice","relationships","version","textBefore","textAfter")},indent=2))


if __name__ == "__main__":
    asyncio.run(run())
