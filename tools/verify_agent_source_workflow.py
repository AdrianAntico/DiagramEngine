"""Verify the installed agent workflow against the frozen jsonschema source package."""

import asyncio
from hashlib import sha256
from importlib.metadata import distribution
import json
import os
from pathlib import Path
import shutil
import sys
import time
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import diagramengine as de
from mcp import Client, StdioServerParameters

async def verify(folder):
    folder.mkdir()
    staging=folder/"source"/"jsonschema"
    staging.mkdir(parents=True)
    package=distribution("jsonschema")
    if package.version != "4.26.0":
        raise RuntimeError("Use the frozen jsonschema 4.26.0 witness")
    original=Path(package.locate_file("jsonschema"))
    for path in sorted(original.glob("*.py")):
        shutil.copyfile(path,staging/path.name)
    config=StdioServerParameters(command=sys.executable,
        args=["-m","diagramengine","--workspace",str(folder),"mcp"],env=dict(os.environ))
    receipt=[]
    async with Client(config) as client:
        async def call(name,**args):
            start=time.perf_counter()
            result=await client.call_tool(name,args)
            receipt.append({"tool":name,"milliseconds":round((time.perf_counter()-start)*1000,1),"error":result.is_error})
            assert not result.is_error,(name,result.content)
            return result.structured_content

        catalog={tool.name:tool.input_schema for tool in (await client.list_tools()).tools}
        for name in ("diagram_import_python_source","diagram_review_routes","diagram_fit_labels",
                     "diagram_render_preview","diagram_separate_captions","diagram_reconstruct_raster"):
            assert catalog[name]["additionalProperties"] is False
        source=await call("diagram_import_python_source",source_root="source",title="JSON Schema validation | declared Python imports")
        assert source["metadata"]["source"]["files"]==len(list(staging.glob("*.py")))
        validators=next(n for n in source["nodes"] if n["metadata"].get("module")=="jsonschema.validators")
        package_ids={n["id"]:n["metadata"].get("module") for n in source["nodes"]}
        source_links={(package_ids[e["source"]],package_ids[e["target"]]) for e in source["edges"]}
        assert ("jsonschema","jsonschema._format") in source_links
        assert ("jsonschema.validators","jsonschema.exceptions") in source_links
        assert ("jsonschema.validators","jsonschema._format") not in source_links
        for node in source["nodes"]:
            metadata=node["metadata"]
            if "source_path" in metadata:
                path=folder/"source"/metadata["source_path"]
                assert metadata["source_sha256"]==sha256(path.read_bytes()).hexdigest()
        graph=await call("diagram_arrange",document=source)
        original_preview=await call("diagram_render_preview",document=graph,output="current",width=1600,height=900,
                                    minimum_label_size=12,channel="chrome")
        routes=await call("diagram_review_routes",document=graph)
        reviewed=await call("diagram_restyle",document=graph,design={
          "theme":{"mode":"executive","font_family":"Arial","background":"#EDF3F8"},
          "node_style":{"fill":"#FFFFFF","fill_end":"#E3EEF8","border_color":"#5682A8","color":"#153753"},
          "group_style":{"fill":"#DDE9F4","border_color":"#97AEC3","color":"#163857","shadow":False},
          "edge_style":{"color":"#47758E","width":2.4,"opacity":0.78},
          "typography":{"body_size":22,"scale":1.18,"font_family":"Arial","heading_family":"Georgia"},
        })
        clipped_ids=list(dict.fromkeys(f["id"] for f in original_preview["findings"]
                             if f["kind"]=="node" and f["role"]=="label" and "clipped-text" in f["issues"]))
        if clipped_ids:
            reviewed=await call("diagram_fit_labels",document=reviewed,ids=clipped_ids)
        else:
            reviewed=await call("diagram_fit_labels",document=reviewed)
        final=await call("diagram_render_preview",document=reviewed,output="reviewed",width=1600,height=900,
                         minimum_label_size=12,channel="chrome")
        assert final["nativeSha256"]!=original_preview["nativeSha256"]
        assert reviewed["metadata"]==source["metadata"]
        assert [{k:n[k] for k in ("id","label","ports","metadata")} for n in reviewed["nodes"]]==[
            {k:n[k] for k in ("id","label","ports","metadata")} for n in source["nodes"]]
        assert [{k:e[k] for k in ("id","source","target","metadata")} for e in reviewed["edges"]]==[
            {k:e[k] for k in ("id","source","target","metadata")} for e in source["edges"]]
        evidence=await call("diagram_analyze_dependencies",document=reviewed,edges=[e["id"] for e in reviewed["edges"]],
                            targets=[validators["id"]],prerequisite_end="target")
        await call("diagram_save",document=reviewed,path="reviewed.diagram.json")
        for fmt,extension in [("html","html"),("pptx","pptx"),("python","py"),("r","R")]:
            args={"document":reviewed,"path":"reviewed."+extension,"format":fmt}
            if fmt=="html":args["mode"]="reader"
            await call("diagram_export",**args)
        assert await call("diagram_open",path="reviewed.diagram.json")==reviewed
        blocked=await client.call_tool("diagram_render_preview",{"document":reviewed,"output":"../outside"})
        assert blocked.is_error and not (folder.parent/"outside").exists()
    ns={"p":"http://schemas.openxmlformats.org/presentationml/2006/main",
        "a":"http://schemas.openxmlformats.org/drawingml/2006/main"}
    with ZipFile(folder/"reviewed.pptx") as archive:
        slide=ET.fromstring(archive.read("ppt/slides/slide1.xml"))
        connectors=slide.findall(".//p:cxnSp",ns)
        assert len(connectors)==len(reviewed["edges"])
        assert all(c.find(".//a:stCxn",ns) is not None and c.find(".//a:endCxn",ns) is not None for c in connectors)
    summary={"installedSource":"jsonschema "+package.version,"modules":source["metadata"]["source"]["files"],
             "edges":len(reviewed["edges"]),"pointedModule":validators["id"],"calls":receipt,
             "humanEdits":0,"before":original_preview["text"],"after":final["text"],
             "beforeFrameUsage":original_preview["occupiedFrameRatio"],"afterFrameUsage":final["occupiedFrameRatio"],
             "estimatedCrossingPairs":len(routes["intersections"]["pairs"]),"declaredTargetPlan":evidence}
    (folder/"receipt.json").write_text(json.dumps(summary,indent=2),encoding="utf-8")
    print(json.dumps({k:v for k,v in summary.items() if k not in ("declaredTargetPlan","calls")},indent=2))

asyncio.run(verify(Path(sys.argv[1])))
