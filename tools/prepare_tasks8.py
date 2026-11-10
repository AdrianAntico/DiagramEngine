"""Freeze representative tasks using only the installed public DiagramEngine API.
No competitor data fabrication, foreign hidden answers, or analytical inference.
"""
from pathlib import Path
import sys,json,hashlib
import diagramengine as de
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
def node(i,label,kind="service",details="",parent=None):
 n=de.Node(i,label,NodeContentParams=de.NodeContentParams(kind=kind,details=details))
 n=de.Update(de.Diagram([n],id="sizing"),i,NodeParams=de.NodeParams(**dict(n["NodeParams"],parent=parent)))["nodes"][0] if parent is None else dict(n,NodeParams=dict(n["NodeParams"],parent=parent))
 return n
def group(i,label,parent=None):return de.Node(i,label,NodeParams=de.NodeParams(shape="group",width=500,height=300,parent=parent))
def edge(i,a,b,label=""):return de.Edge(i,a,b,label,EdgeParams=de.EdgeParams(routing="orthogonal"))
def make(name,nodes,edges,mode="paper"):
 return de.Arrange(de.Diagram(nodes,edges,id=name,title=name.replace("-"," ").title(),ThemeParams=de.ThemeParams(mode=mode),LayoutParams=de.LayoutParams(algorithm="elk-layered",gap=40,rank_gap=90),EditorParams=de.EditorParams(height=900,inspector=False),metadata={"scope":"Illustrative explicitly supplied technical task, no scientific inference","zero":-0.0,"ulp":1.0000000000000002,"quantity":"12345678901234567890.123"}))
tasks={}
tasks["uml"]=make("uml",[group("domain","Declared domain"),node("sample","Sample","uml-class","+ id: string\n+ value: binary64","domain"),node("store","Repository","uml-class","+ save(sample): void","domain"),node("adapter","Reader adapter","uml-component","Prepared input only")],[edge("save","sample","store","save"),edge("read","store","adapter","supplied records")],"ink")
tasks["erd"]=make("erd",[node("customer","Customer","erd-entity","PK customer_id\nname: supplied text"),node("observation","Observation","erd-entity","PK observation_id\nFK customer_id\nvalue: supplied binary64"),node("measure","Measure","erd-entity","PK measure_id\nunit: supplied text")],[edge("owns","customer","observation","declared owner"),edge("measures","measure","observation","declared unit")])
tasks["process"]=make("process",[node("start","Start","bpmn-start"),node("prepare","Prepare","bpmn-task","Retain supplied values"),node("check","Accepted?","bpmn-gateway"),node("review","Review","bpmn-task","Explicit approval"),node("end","End","bpmn-end")],[edge("s","start","prepare"),edge("p","prepare","check"),edge("c","check","review","yes"),edge("r","review","prepare","revise"),edge("e","review","end","approved")])
tasks["architecture"]=make("architecture",[group("system","Research system"),group("inputs","Prepared inputs","system"),node("source","Source","service","Stable supplied IDs","inputs"),node("api","API","uml-component","Inspect / Update / Save","system"),node("viewer","Reader","service","Pan / zoom / inspect")],[edge("a","source","api","prepared rows"),edge("b","api","viewer","native diagram")],"ink")
tasks["pipeline"]=make("pipeline",[node("input","Prepared table","erd-entity","Stable ID / supplied value"),node("validate","Contract check","service","Reject invalid input"),node("persist","Artifact store","uml-component","Native JSON + readable code"),node("publish","Export","service","Editable objects")],[edge("a","input","validate"),edge("b","validate","persist"),edge("c","persist","publish")])
tasks["scientific"]=make("scientific",[group("study","Supplied scientific workflow"),node(1,"Instrument","service","No inferred uncertainty","study"),node("1","Calibration","service","Supplied calibration record","study"),node("archive","Repository","erd-entity","Exact binary64 / stable ID","study")],[edge("a",1,"1","supplied observation"),edge("b","1","archive","supplied record")],"ink")
tasks["nested"]=make("nested",[group("root","Declared dependencies"),group("a","Team A","root"),group("b","Team B","root"),node("a1","Data API","service","Authored dependency","a"),node("a2","Storage","service","Prepared data","a"),node("b1","Reports","service","Explicit export","b"),node("b2","Reader","service","No mutation","b")],[edge("e1","a1","a2"),edge("e2","a1","b1"),edge("e3","b1","b2")])
if len(sys.argv)>2:tasks["large"]=de.Open(Path(sys.argv[2])/"1000-2.json")
tasks["editing"]=de.Update(tasks["architecture"],"api",NodeContentParams=de.NodeContentParams(kind="uml-component",details="Reviewed API\nOnly explicit input"))
tasks["interchange"]=de.Update(tasks["uml"],"adapter",label="Revised adapter")
records=[]
for name,d in tasks.items():
 folder=out/name;folder.mkdir(exist_ok=True);native=folder/"diagram.json";de.Save(d,native);de.Export(d,folder/"author.html");de.Export(d,folder/"reader.html",mode="reader")
 for lang,suffix in [("python","py"),("r","R")]:de.Export(d,folder/("example."+suffix),format=lang)
 if name!="large":
  de.Export(d,folder/"editable.pptx")
  for fmt in ["mermaid","dot","drawio"]:
   path=folder/("diagram."+fmt);de.Export(d,path);assert de.Import(path)==d
 records.append({"task":name,"nativeSHA256":hashlib.sha256(native.read_bytes()).hexdigest(),"nodes":len(d["nodes"]),"edges":len(d["edges"]),"expected":"All supplied typed IDs, parentage, endpoints, labels and exact numeric metadata; visual editing preserves unrelated records; native undo/redo and Save/Open","scope":"Illustrative benchmark, not observed operational/scientific data"})
(out/"TASKS.json").write_text(json.dumps(records,indent=2),encoding="utf8");print("Prepared",len(records),"frozen tasks from",de.__file__)
