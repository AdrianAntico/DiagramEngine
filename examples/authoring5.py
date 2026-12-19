"""Four complete native examples using only installed DiagramEngine public APIs.
Run in an output directory. Coordinates are authored, not inferred relationships.
"""
from pathlib import Path
from diagramengine import *


def box(id, label, x, y, parent=None, shape="roundrect", lane=False, fill=None, width=200, height=80):
    return Node(id, label, NodeParams=NodeParams(x=x, y=y, parent=parent, shape=shape, width=width, height=height),
                NodeStyleParams=(
                    NodeStyleParams(fill=fill, border_width=1, shadow=False) if lane else
                    NodeStyleParams(font_size=14, border_color="#b67a25", fill="#fff8e8", radius=10)
                    if shape == "diamond" else
                    NodeStyleParams(font_size=15, border_width=1.25, radius=14)
                ))

def lane(id, label, x, y, width=1100, height=180, fill=None):
    return box(id, label, x, y, shape="group", lane=True, fill=fill, width=width, height=height)

def edge(id, source, target, label="", **options):
    return Edge(id, source, target, label, EdgeParams=EdgeParams(routing="orthogonal", **options), EdgeStyleParams=EdgeStyleParams(font_size=11, width=1.75))

def document(id, title, nodes, edges, ink=False):
    return Diagram(nodes, edges, id=id, title=title,
        ThemeParams=ThemeParams(mode="ink" if ink else "paper"),
        EditorParams=EditorParams(height=850, inspector=False),
        LayoutParams=LayoutParams(direction="LR", gap=55, rank_gap=105),
        metadata={"scope":"Illustrative supplied relationships; no analytical inference or execution", "quantity":"1.0000000000000002", "zero":"-0"})

architecture = document("architecture-5", "A resilient publication platform", [
    lane("ingress", "01 / INGRESS AND VALIDATION", 30, 40, 1100, 190),
    lane("core", "02 / RETAINED SERVICES", 30, 260, 1100, 190),
    lane("delivery", "03 / PUBLICATION AND OPERATIONS", 30, 480, 1100, 190),
    box("client", "Prepared request", 35, 65, "ingress"), box("gateway", "API gateway", 350, 65, "ingress"), box("validate", "Validate contract", 700, 65, "ingress"),
    box("worker", "Revision worker", 35, 65, "core"), box("store", "Immutable storage", 350, 65, "core", "ellipse"), box("audit", "Audit trail", 700, 65, "core", "note"),
    box("publish", "Publish retained result", 35, 65, "delivery"), box("reader", "Reader delivery", 350, 65, "delivery"), box("monitor", "Operational review", 700, 65, "delivery"),
], [edge("a1","client","gateway","Request"), edge("a2","gateway","validate","Check"), edge("a3","validate","worker","Admit"), edge("a4","worker","store","Persist"), edge("a5","store","audit","Record"), edge("a6","store","publish","Retained revision"), edge("a7","publish","reader","Deliver"), edge("a8","reader","monitor","Observe")], True)

process = document("process-5", "A multi-lane evidence review process", [
    lane("requestor", "REQUESTOR / DECLARE AND REVISE", 30, 40), lane("analyst", "ANALYST / PREPARE AND REVIEW", 30, 250), lane("reviewer", "GOVERNANCE / APPROVE AND RETAIN", 30, 460),
    box("request", "Declare evidence", 35, 65, "requestor"), box("clarify", "Clarify scope", 380, 65, "requestor"), box("revise", "Revise supplied inputs", 770, 65, "requestor"),
    box(1, "Prepare observations", 35, 65, "analyst"), box("1", "Review complete?", 380, 65, "analyst", shape="diamond"), box("assemble", "Assemble evidence", 770, 65, "analyst"),
    box("approve", "Approve publication", 35, 65, "reviewer"), box("retain", "Retain revision", 380, 65, "reviewer", "note"), box("release", "Deliver artifact", 770, 65, "reviewer"),
], [edge("p1","request","clarify","Scope"),edge("p2","clarify",1,"Prepare"),edge("p3",1,"1","Check"),edge("p4","1","assemble","Yes"),edge("p5","1","revise","No"),edge("p6","revise",1,"New revision"),edge("p7","assemble","approve","Submit"),edge("p8","approve","retain","Accept"),edge("p9","retain","release","Deliver")])

hierarchy = document("hierarchy-5", "Dependency ownership and delivery boundaries", [
    lane("platform", "PLATFORM / EXPLICIT DEPENDENCIES", 25, 30, 1150, 650),
    box("author", "Authoring", 30, 75, "platform", "group", width=310, height=500),
    box("persist", "Persistence", 410, 75, "platform", "group", width=310, height=500),
    box("publish", "Publication", 790, 75, "platform", "group", width=310, height=500),
    *[box(id,label,50,70+i*135,parent) for parent, values in [
        ("author",[("code","Typed source"),("editor","Visual authoring"),("geometry","Manual geometry")]),
        ("persist",[("json","Native document"),("history","Undo history"),("identities","Stable identities")]),
        ("publish",[("html","Interactive HTML"),("pptx","Editable PowerPoint"),("svg","Scoped SVG / PNG")]),
    ] for i,(id,label) in enumerate(values)],
], [edge("h1","code","json","Reconstruct"),edge("h2","editor","json","Save"),edge("h3","geometry","identities","Preserve"),edge("h4","json","html","Mount"),edge("h5","json","pptx","Native objects"),edge("h6","identities","svg","Scoped export")])

scientific = document("scientific-5", "An explicit analytical evidence workflow", [
    lane("observe", "OBSERVE / SUPPLIED INPUTS", 30, 40, 1100, 190), lane("assess", "ASSESS / OWNER-PROVIDED RESULTS", 30, 265, 1100, 190), lane("communicate", "COMMUNICATE / PRESERVE QUALIFICATIONS", 30, 490, 1100, 190),
    box("instrument", "Instrument records", 35, 65, "observe"), box("prepared", "Prepared observations", 365, 65, "observe"), box("contract", "Units and provenance", 735, 65, "observe", "note"),
    box("method", "Qualified owner method", 35, 65, "assess"), box("result", "Supplied estimates", 365, 65, "assess"), box("uncertainty", "Uncertainty supplied?", 735, 65, "assess", shape="diamond"),
    box("explain", "Scientific explanation", 35, 65, "communicate"), box("limits", "Record limitations", 365, 65, "communicate", "note"), box("artifact", "Retained evidence", 735, 65, "communicate"),
], [edge("s1","instrument","prepared","Prepare"),edge("s2","prepared","contract","Qualify"),edge("s3","prepared","method","Explicit analysis"),edge("s4","method","result","Supplied output"),edge("s5","result","uncertainty","Inspect"),edge("s6","result","explain","Explain"),edge("s7","uncertainty","limits","Record scope"),edge("s8","explain","limits","Qualify"),edge("s9","limits","artifact","Retain")])

for name, diagram in [("architecture",architecture),("process",process),("hierarchy",hierarchy),("scientific",scientific)]:
    Save(diagram, name+"-5-initial.json")
    Export(diagram, name+"-5.html")
    Path(name+"-5.R").write_text(Code(diagram,"r"),encoding="utf8")
    Path(name+"-5.py").write_text(Code(diagram),encoding="utf8")
    Export(diagram, name+"-5.pptx")
