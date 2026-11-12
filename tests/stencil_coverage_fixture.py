"""Installed stencil coverage in three connected technical diagrams."""
from base64 import b64encode
from pathlib import Path
import json
import os
import struct
import zlib
from diagramengine import (Code, Diagram, Edge, EdgeParams, EditorParams, Export,
                           ImageParams, Node, NodeContentParams, NodeParams, Open,
                           Port, Save, ThemeParams)


def swatch():
    def block(name, payload):
        return struct.pack(">I", len(payload)) + name + payload + struct.pack(">I", zlib.crc32(name+payload))
    width, height = 96, 40
    rows = bytearray()
    for y in range(height):
        rows.append(0)
        for x in range(width):
            line = abs(y - (22 + (x % 24)//5 - x//12)) < 2
            rows.extend((8, 127, 140) if line else (226, 240, 245))
    data = (b"\x89PNG\r\n\x1a\n" + block(b"IHDR", struct.pack(">2I5B",width,height,8,2,0,0,0))
            + block(b"IDAT",zlib.compress(rows)) + block(b"IEND",b""))
    return "data:image/png;base64,"+b64encode(data).decode("ascii")


def node(id, label, x, y, shape, parent=None, size=(165,78), kind="plain", details="", image=None):
    ports = () if shape in ("group","image","note") else [
        Port("in",side="left",direction="input"), Port("out",side="right",direction="output")]
    return Node(id,label,NodeParams=NodeParams(x=x,y=y,width=size[0],height=size[1],shape=shape,parent=parent),
                NodeContentParams=NodeContentParams(kind=kind,details=details),ImageParams=image,
                ports=ports,metadata={"signed":-0.0,"ulp":1.0000000000000002} if id==7 else None)


def diagram(id, title, nodes, pairs, theme):
    def identity(i):
        return 5 if id=="software-stencils" and i==0 else "5" if id=="software-stencils" and i==1 else f"link-{i}"
    edges=[Edge(identity(i),a,b,EdgeParams=EdgeParams(routing="orthogonal",source_port="out",target_port="in"))
           for i,(a,b) in enumerate(pairs)]
    return Diagram(nodes,edges,id=id,title=title,ThemeParams=ThemeParams(mode=theme),
                   EditorParams=EditorParams(height=850,inspector=False))


def fixtures():
    intake=node("intake","Intake lane",30,26,"group",size=(1135,210))
    review=node("review","Review and filing",30,270,"group",size=(1135,210))
    row1=[("start","New request","terminator"),("form","Enter details","manual-input"),
          ("data","Read observations","input-output"),("prepare","Prepare record","preparation"),
          ("verify","Complete?","diamond")]
    row2=[("analysis","Apply checks","subprocess"),("memo","Issue note","document"),
          ("cache","Stage record","internal-storage"),("store","Archive","database"),
          ("manual","Manual review","manual-operation"),("handoff","Next process","off-page")]
    nodes=[intake,review]
    for parent,row,spacing in [("intake",row1,216),("review",row2,176)]:
        nodes.extend(node(key,label,40+i*spacing,75,shape,parent,size=(143,78))
                     for i,(key,label,shape) in enumerate(row))
    pairs=[(a[0],b[0]) for row in (row1,row2) for a,b in zip(row,row[1:])]+[("verify","analysis")]
    yield diagram("process-stencils","Process and storage stencils",nodes,pairs,"paper")
    software=[
        node("container","Application boundary",28,20,"group",size=(1120,650)),
        node(7,"Observation API",45,90,"roundrect","container",(220,142),"service","POST /samples"),
        node("7","Pipeline adapter",350,90,"rectangle","container",(220,142),"uml-component","Receive input"),
        node("cloud","Worker pool",700,125,"cloud","container",(180,105)),
        node("model","Observation",45,320,"rectangle","container",(220,142),"uml-class","id: str\nvalue: float"),
        node("entity","Sample record",350,320,"rectangle","container",(220,142),"erd-entity","PK sample_id"),
        node("storage","Object storage",700,345,"database","container",(180,105)),
        node("note","Prepared inputs only",880,125,"note","container",(185,84)),
        node("image","Illustrative trace",880,344,"image","container",(180,100),
             image=ImageParams(src=swatch(),alt="Illustrative sample trace",fit="contain")),
    ]
    yield diagram("software-stencils","Software and scientific workflow stencils",software,
                  [(7,"7"),("7","cloud"),("model","entity"),("entity","storage"),("cloud","storage")],"ink")
    bpmn=[node("open","Start",45,185,"ellipse",size=(90,90),kind="bpmn-start"),
          node("task","Review",228,160,"roundrect",size=(180,135),kind="bpmn-task",details="Check supplied inputs"),
          node("decision","Eligible?",500,162,"diamond",size=(135,135),kind="bpmn-gateway"),
          node("done","End",738,185,"ellipse",size=(90,90),kind="bpmn-end")]
    yield diagram("bpmn-stencils","Typed process stencils",bpmn,
                  [("open","task"),("task","decision"),("decision","done")],"paper")


def main(root):
    inventory=[]
    for document in fixtures():
        name=document["id"]
        native=root/f"{name}.json"
        Save(document,native)
        reopened=root/f"{name}-reopened.json"
        Save(Open(native),reopened)
        assert native.read_bytes()==reopened.read_bytes()
        for language in ("python","r"):
            suffix="py" if language=="python" else "R"
            (root/f"{name}-code.{suffix}").write_text(Code(document,language=language),encoding="utf-8")
        values={}
        exec(Code(document),values)
        reconstructed=root/f"{name}-reconstructed.json"
        Save(values["diagram"],reconstructed)
        assert native.read_bytes()==reconstructed.read_bytes()
        for extension in ("html","pptx"):
            Export(document,root/f"{name}-python.{extension}")
        inventory.append({"id":name,"nodes":len(document["nodes"]),"edges":len(document["edges"]),
            "shapes":sorted({n["NodeParams"]["shape"] for n in document["nodes"]}),
            "kinds":sorted({n["NodeContentParams"]["kind"] for n in document["nodes"]})})
    (root/"STENCIL-INVENTORY.json").write_text(json.dumps(inventory,indent=2),encoding="utf-8")
    assert len({v for d in inventory for v in d["shapes"]})==18
    assert len({v for d in inventory for v in d["kinds"]})==9
    print(json.dumps(inventory))


if __name__=="__main__":
    main(Path(os.environ["DIAGRAMENGINE_EVIDENCE"]))
