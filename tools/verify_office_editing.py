"""Exercise installed PowerPoint invisibly on copied qualification artifacts."""
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as E
from hashlib import sha256
import argparse
import json
import win32com.client
import pythoncom
from office_process import start_powerpoint, close_powerpoint

def flatten(collection):
    for i in range(1, collection.Count+1):
        shape=collection.Item(i)
        yield shape
        if shape.Type==6:
            yield from flatten(shape.GroupItems)

def indexed(slide):
    result={}
    for shape in flatten(slide.Shapes):
        assert shape.Name not in result, shape.Name
        result[shape.Name]=shape
    return result

def attachments(items):
    pairs={}
    for name,shape in items.items():
        if shape.Connector==-1:
            link=shape.ConnectorFormat
            assert link.BeginConnected==link.EndConnected==-1,name
            pairs[name]=(link.BeginConnectedShape.Name,link.EndConnectedShape.Name)
    return pairs

def connection_sites(items):
    return {name:(shape.ConnectorFormat.BeginConnectionSite,shape.ConnectorFormat.EndConnectionSite)
            for name,shape in items.items() if shape.Connector==-1}

def payload(path):
    with ZipFile(path) as p:
        names=[name for name in p.namelist() if name.startswith("customXml/") and name.endswith(".xml")]
        return {name:E.fromstring(p.read(name)).text for name in names if E.fromstring(p.read(name)).tag.endswith("diagramengine")}

def native_node_objects(archives):
    """Identify real non-container nodes in the native Export object mapping."""
    result=set()
    for text in archives.values():
        value=json.loads(text)
        document=value.get("document",{})
        if document.get("format")!="DiagramEngine":
            continue
        ids={node["id"] for node in document["nodes"] if node["NodeParams"]["shape"]!="group"}
        result.update(item["object"] for item in value.get("objects",[])
                      if item.get("kind")=="node" and isinstance(item.get("object"),int)
                      and isinstance(item.get("id"),(str,int,float)) and item["id"] in ids)
    return result

def run(app,source,out,reroute=False,text_name=None):
    out.mkdir()
    original=sha256(source.read_bytes()).hexdigest()
    before_payload=payload(source)
    assert before_payload
    presentation=app.Presentations.Open(str(source),-1,0,0)
    try:
        assert presentation.Windows.Count==0
        slide=presentation.Slides.Item(1)
        items=indexed(slide)
        pairs=attachments(items)
        original_sites=connection_sites(items)
        groups=[item for item in items.values() if item.Type==6]
        texts=[shape for shape in items.values() if shape.HasTextFrame==-1 and shape.TextFrame.HasText==-1 and shape.Connector!= -1]
        assert groups and texts and pairs
        text=texts[-1] if text_name is None else next((shape for shape in texts if shape.Name==text_name),None)
        assert text is not None, f"No editable text shape named {text_name!r}"
        text_name=text.Name
        before=text.TextFrame.TextRange.Text
        text.TextFrame.TextRange.Text=before+" / Office edited"
        before_left=text.Left
        text.Left=before_left+6.0
        text.Fill.Solid()
        text.Fill.ForeColor.RGB=0xDDEEFF
        text.TextFrame.TextRange.Font.Bold=-1
        group=groups[0]
        group_name=group.Name
        group_before=group.Top
        group.Top=group_before+8.0
        assert attachments(indexed(slide))==pairs
        assert connection_sites(indexed(slide))==original_sites
        edge_name=next(iter(pairs))
        edge=items[edge_name]
        native_ids=native_node_objects(before_payload)
        alternate=next(shape for shape in items.values() if
                       (":node:" in shape.Name or (shape.Name.startswith("DE node ") and shape.Id in native_ids))
                       and shape.Name not in pairs[edge_name])
        # Change the endpoint through the actual native connector API.
        edge.ConnectorFormat.EndDisconnect()
        edge.ConnectorFormat.EndConnect(alternate,1)
        if reroute:
            edge.RerouteConnections()
        pairs[edge_name]=(pairs[edge_name][0],alternate.Name)
        assert attachments(indexed(slide))==pairs
        expected_sites=connection_sites(indexed(slide))
        slide.Export(str(out/"before-save.png"),"PNG",1280,720)
        result=out/"office-edited.pptx"
        presentation.SaveAs(str(result),24)
    finally:
        presentation.Close()
    saved=app.Presentations.Open(str(result),-1,0,0)
    try:
        assert saved.Windows.Count==0
        restored=indexed(saved.Slides.Item(1))
        assert restored.keys()==items.keys()
        assert restored[text_name].TextFrame.TextRange.Text==before+" / Office edited"
        assert restored[text_name].TextFrame.TextRange.Font.Bold==-1
        assert restored[text_name].Fill.ForeColor.RGB==0xDDEEFF
        assert abs(restored[text_name].Left-before_left-6)<.1
        assert abs(restored[group_name].Top-group_before-8)<.1
        assert attachments(restored)==pairs
        assert connection_sites(restored)==expected_sites
        saved.Slides.Item(1).Export(str(out/"reopened.png"),"PNG",1280,720)
    finally:
        saved.Close()
    assert payload(result)==before_payload
    assert sha256(source.read_bytes()).hexdigest()==original
    return {"source":str(source),"sourceSha256":original,"officeVersion":app.Version,
            "editMethod":"PowerPoint COM with Presentations.Open WithWindow=false",
            "text":text_name,"movedGroup":group_name,"connectors":len(pairs),"textEdited":True,
            "groupMoved":True,"nativeConnectorReattached":edge_name,"captionPositionPreserved":True,
            "reconnectedTarget":pairs[edge_name][1],"connectionSitesPreserved":True,
            "officeRerouteRequested":reroute,"reconnectedSites":expected_sites[edge_name],"freshOpenExactEdits":True,
            "archivalPayloadPreserved":True,"noPresentationWindows":True}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="A new evidence directory")
    parser.add_argument("presentations", type=Path, nargs="+", help="Native DiagramEngine PPTX files")
    parser.add_argument("--reroute", action="store_true", help="Ask native Office to choose the reconnected path/sites")
    parser.add_argument("--text-shape", help="Edit the exact native shape name in each presentation")
    args=parser.parse_args()
    sources=[path.resolve(strict=True) for path in args.presentations]
    target=args.output.resolve()
    target.mkdir(parents=True, exist_ok=False)
    pythoncom.CoInitialize()
    try:
        app,pid=start_powerpoint(win32com.client)
    except BaseException:
        pythoncom.CoUninitialize()
        raise
    try:
        assert app.Presentations.Count==0
        app.DisplayAlerts=1
        app.AutomationSecurity=3
        receipts=[]
        for i,source in enumerate(sources,1):
            receipts.append(run(app,source,target/f"presentation-{i}",args.reroute,args.text_shape))
        (target/"receipt.json").write_text(json.dumps(receipts,indent=2),encoding="utf-8")
        print(json.dumps(receipts))
    finally:
        try:
            if not close_powerpoint(app,pid):
                raise RuntimeError("PowerPoint became interactive or ownership changed. The application was retained.")
        finally:
            pythoncom.CoUninitialize()
if __name__=="__main__":
    main()
