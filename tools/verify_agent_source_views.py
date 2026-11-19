"""Verify the installed source view and vector publishing workflow."""
import asyncio
from hashlib import sha256
import json
import os
from pathlib import Path
from shutil import copytree
import sys
from xml.etree import ElementTree
from zipfile import ZipFile

import diagramengine as de
from mcp import Client, StdioServerParameters
from pypdf import PdfReader
from pypdf.generic import ContentStream

def verify_pdf(path):
    pdf=PdfReader(path)
    assert len(pdf.pages)==1
    page=pdf.pages[0]
    assert "validators.py" in page.extract_text()
    assert abs(float(page.mediabox.width)-1200)<.25 and abs(float(page.mediabox.height)-675)<.25
    operators={operator for _,operator in page.get_contents().operations}
    for value in page["/Resources"].get("/XObject",{}).values():
        form=value.get_object()
        if form.get("/Subtype")=="/Form":
            operators.update(operator for _,operator in ContentStream(form,pdf).operations)
    assert {b"m",b"l"}.issubset(operators)
    assert not page.images
    return [float(page.mediabox.width),float(page.mediabox.height)]

async def verify(before,folder):
    folder.mkdir()
    stage=folder/"source-refresh"
    copytree(before/"source",stage)
    source=de.Open(before/"reviewed.diagram.json")
    target=next(n["id"] for n in source["nodes"] if n["metadata"].get("module")=="jsonschema.validators")
    config=StdioServerParameters(command=sys.executable,
        args=["-m","diagramengine","--workspace",str(folder),"mcp"],env=dict(os.environ))
    calls=[]
    async with Client(config) as client:
        async def call(name,**args):
            result=await client.call_tool(name,args)
            assert not result.is_error,(name,result.content)
            calls.append(name)
            return result.structured_content

        view_id="validator-static-prerequisites"
        options={"targets":[target],"id":view_id,"prerequisite_end":"target",
                 "title":"Validator prerequisites | declared local imports"}
        proposal=await call("diagram_dependency_view",document=source,edges=[e["id"] for e in source["edges"]],**options)
        focus,scope=proposal["document"],proposal["scope"]
        assert scope["targets"]==[target] and len(scope["nodes"])==6 and len(scope["edges"])==14
        assert len(scope["containing_groups"])==1 and focus["metadata"]==source["metadata"]
        for field in ("nodes","edges"):
            retained={item["id"]:item for item in source[field]}
            assert all(item==retained[item["id"]] for item in focus[field])

        stops=[[0,"#FFFFFF",1],[.46,"#D5F0EC",1],[1,"#DAE7F7",1]]
        styled=await call("diagram_restyle",document=focus,design={
            "theme":{"mode":"executive","font_family":"Arial","background":"#EEF5F6"},
            "node_style":{"fill":"#FFFFFF","fill_stops":stops,"shadow":False,"border_color":"#397786","color":"#103648"},
            "group_style":{"fill":"#DFEDF2","border_color":"#799CA5","color":"#153548","shadow":False},
            "edge_style":{"color":"#426E88","width":2.4,"opacity":.78},
            "typography":{"body_size":22,"scale":1.18,"font_family":"Arial","heading_family":"Georgia"},
        })
        assert all(n["NodeStyleParams"]["fill_stops"]==stops for n in styled["nodes"] if n["id"] in scope["nodes"])
        layouts=[]
        for direction in ("LR","TB"):
            candidate=await call("diagram_arrange",document=styled,LayoutParams={
                **styled["LayoutParams"],"algorithm":"elk-layered","direction":direction})
            report=await call("diagram_render_preview",document=candidate,output=direction,width=1600,height=900,
                              minimum_label_size=16,channel="chrome",pdf=True)
            routes=await call("diagram_review_routes",document=candidate)
            paper=verify_pdf(folder/direction/"diagram.pdf")
            layouts.append((direction,candidate,report,paper,len(routes["intersections"]["pairs"])))
        def rank(candidate):
            _, _, report, _, crossings=candidate
            text=report["text"]
            return (text["clipped"],text["small"], crossings,-text["smallestPx"],-report["occupiedFrameRatio"])
        chosen,best,preview,paper,crossings=min(layouts,key=rank)
        assert preview["text"]["clipped"]==0 and preview["text"]["small"]==0
        await call("diagram_save",document=best,path="focused.diagram.json")
        await call("diagram_export",document=best,path="focused.pptx",format="pptx")
        await call("diagram_export",document=best,path="focused.html",format="html",mode="reader")
        await call("diagram_export",document=best,path="focused.dot",format="dot")
        assert await call("diagram_open",path="focused.diagram.json")==best

        reviewed=await call("diagram_update",document=focus,target=target,label="Validator implementation")
        file=stage/"jsonschema"/"validators.py"
        file.write_bytes(file.read_bytes()+b"\nimport jsonschema._typing\n")
        fresh=await call("diagram_import_python_source",source_root="source-refresh",id=source["id"],title=source["title"])
        updated=await call("diagram_dependency_view",document=fresh,edges=[e["id"] for e in fresh["edges"]],**options)
        known={n["id"]:n["metadata"].get("module") for n in updated["document"]["nodes"]}
        assert len(updated["scope"]["nodes"])==7 and len(updated["scope"]["edges"])==16
        assert ("jsonschema.validators","jsonschema._typing") in {
            (known[e["source"]],known[e["target"]]) for e in updated["document"]["edges"]}
        accepted=await call("diagram_reconcile_revisions",base=focus,reviewed=reviewed,incoming=updated["document"])
        assert accepted["status"]=="ready", accepted
        retained=de.Inspect(accepted["document"],target)
        assert retained["label"]=="Validator implementation"
        assert retained["metadata"]["source_sha256"]==sha256(file.read_bytes()).hexdigest()
        assert accepted["document"]["metadata"]["source"]==fresh["metadata"]["source"]
        await call("diagram_save",document=accepted["document"],path="refreshed.diagram.json")

    ns={"p":"http://schemas.openxmlformats.org/presentationml/2006/main","a":"http://schemas.openxmlformats.org/drawingml/2006/main"}
    with ZipFile(folder/"focused.pptx") as deck:
        slide=ElementTree.fromstring(deck.read("ppt/slides/slide1.xml"))
        connectors=slide.findall(".//p:cxnSp",ns)
        assert len(connectors)==14
        assert all(e.find(".//a:stCxn",ns) is not None and e.find(".//a:endCxn",ns) is not None for e in connectors)
    receipt={"sourceModules":source["metadata"]["source"]["files"],"sourceEdges":len(source["edges"]),
             "viewScope":scope,"chosen":chosen,
             "layouts":{direction:{"text":report["text"],"crossingPairs":pairs,"paperPoints":size}
                        for direction,_,report,size,pairs in layouts},
             "refreshedScope":updated["scope"],"retainedReviewLabel":retained["label"],
             "exactSourceRefresh":True,"powerPointNativeAttachments":len(connectors),
             "calls":calls,"humanDiagramEdits":0}
    (folder/"receipt.json").write_text(json.dumps(receipt,ensure_ascii=False,indent=2),encoding="utf-8")
    print(json.dumps({k:v for k,v in receipt.items() if k not in ("viewScope","refreshedScope","calls")},indent=2))

if __name__=="__main__":
    asyncio.run(verify(Path(sys.argv[1]),Path(sys.argv[2])))
