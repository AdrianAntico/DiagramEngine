"""Author the Enterprise AI Platform Architecture with installed DiagramEngine."""
import json
from dataclasses import asdict
from pathlib import Path
import sys

from diagramengine import (
    CircuitParams, Code, Diagram, Edge, EdgeParams, EdgeStyleParams, EditorParams,
    EquipmentParams, Export, Node, NodeParams, NodeStyleParams, Open, Port,
    ProjectedRoute, ProjectionEmitterParams, ProjectionLightParams,
    ProjectionMaterialParams, ProjectionParams, ProjectScene, Save, SpatialPart,
    SurfaceParams, SurfacePort, ThemeParams,
)

HERE = Path(__file__).resolve().parent
DATA = json.loads((HERE / "enterprise-ai-platform.json").read_text(encoding="utf-8"))
CYAN, MAGENTA, GOLD, GREEN = "#56E9FF", "#F478F4", "#FFCD6A", "#76F4AD"
INK, WHITE = "#091A2B", "#EAF7FF"


def chart_path(values, area=False):
    lo, hi = min(values), max(values)
    points = [(i / (len(values) - 1), .12 + .76 * (hi - value) / (hi - lo))
              for i, value in enumerate(values)]
    path = " ".join(f"{'L' if i else 'M'} {x:.6f} {y:.6f}"
                    for i, (x, y) in enumerate(points))
    return path + (" L 1 1 L 0 1 Z" if area else "")


def build():
    nodes, edges, parts, routes = [], [], [], []

    def node(id, label, x, y, w, h, *, parent=None, z=900, shape="roundrect",
             hue=CYAN, fill=INK, color=WHITE, font=15, weight=600, border=.8,
             opacity=1, glow=0, path="", metadata=None, ports=(), **style):
        nodes.append(Node(id, label,
            NodeParams=NodeParams(x=x, y=y, width=w, height=h, shape=shape,
                                  parent=parent, z_index=z, path=path),
            NodeStyleParams=NodeStyleParams(fill=fill, color=color, border_color=hue,
                border_width=border, font_size=font, font_weight=weight,
                fill_opacity=opacity, shadow=False, glow_color=hue, glow_radius=glow, **style),
            metadata=metadata, ports=ports))
        return id

    def text(id, label, x, y, w, h, **kwargs):
        return node(id, label, x, y, w, h, shape="rectangle", border=0, opacity=0, **kwargs)

    def group(id, x, y, w, h):
        return node(id, "", x, y, w, h, shape="group", z=-350, border=0, opacity=0)

    def connect(id, source, target, hue, *, dashed=False, direction="directed",
                source_port=None, target_port=None, points=(), kind="data", width=2.2,
                arrowhead="triangle"):
        edges.append(Edge(id, source, target, EdgeParams=EdgeParams(direction=direction,
            routing="straight", arrowhead=arrowhead, source_port=source_port, target_port=target_port,
            waypoints=points, z_index=830, arrow_size=6),
            EdgeStyleParams=EdgeStyleParams(color=hue, width=width,
                dash="dashed" if dashed else "solid", glow_color=hue, glow_radius=6),
            metadata={"flow": kind}))

    def panel(id, x, y, w, h, hue, *, parent=None, z=840):
        return node(id, "", x, y, w, h, parent=parent, z=z, hue=hue, glow=6,
                    fill="#17354D", fill_end="#071727", radius=14)

    def vertical_ports(*names):
        return tuple(Port(name, side=side) for name, side in names)

    node("canvas", "", 0, 0, 1672, 941, z=-900, shape="rectangle",
         fill="#122A4B", border=0, fill_end="#050F1E",
         pattern_path="M 0 .5 L .5 0 L 1 .5 L .5 1 L 0 .5",
         pattern_size=105, pattern_color="#285172", pattern_opacity=.32)
    node("brand", "", 32, 21, 64, 62, shape="path", hue=CYAN, fill=CYAN, border=0,
         path="M 0 .22 L .5 0 L 1 .22 L .5 .44 Z M 0 .5 L .5 .72 L 1 .5 L 1 .62 L .5 .84 L 0 .62 Z M 0 .69 L .5 .91 L 1 .69 L 1 .78 L .5 1 L 0 .78 Z")
    text("title", DATA["title"], 92, 9, 760, 52, font=38, weight=700)
    text("subtitle", "Data  \u2192  Features  \u2192  Training  \u2192  Registry  \u2192  Deployment  \u2192  Monitoring",
         102, 57, 765, 34, font=19, color=CYAN, weight=700)
    panel("legend", 1040, 12, 602, 108, CYAN)
    for i, (label, hue) in enumerate((("DATA FLOW", CYAN), ("MODEL FLOW", MAGENTA),
                                      ("CONTROL / METADATA", GOLD), ("MONITORING / LOGS", GREEN))):
        node(f"legend.line.{i}", "", 1062, 26 + 19*i, 72, 30, shape="path",
             path="M 0 .15 L .95 .15 M .82 .04 L .95 .15 L .82 .26",
             hue=hue, border=2, opacity=0)
        text(f"legend.text.{i}", label, 1142, 17 + 19*i, 201, 30, font=12, color=hue)
    for i, (label, hue) in enumerate((("COMPUTE", CYAN), ("STORAGE", "#68B7FF"),
                                     ("SERVICE", MAGENTA), ("PLATFORM", "#39FFD5"))):
        x, y = 1355 + 136*(i % 2), 24 + 40*(i // 2)
        node(f"legend.shape.{i}", "", x, y, 38, 32, shape="database" if i == 1 else "diamond",
             fill="#17405D", hue=hue, glow=3)
        text(f"legend.kind.{i}", label, x+37, y, 90, 32, font=11)

    # The cabinet banks share one camera. This maps an authored screen point
    # to a world point at the requested height for the fixed oblique view.
    def world(x, y, z=0):
        # Invert the fixed camera on a horizontal plane at the requested elevation.
        along = (y + .882947592858927*z) / (.4694715627858908*1.01)
        across = x / 1.01
        return ((along-across)*.7071067811865476, (along+across)*.7071067811865476, z)

    for i, stage in enumerate(DATA["pipeline"]):
        id, x, w, hue = stage["id"], stage["x"], stage["w"], stage["color"]
        gid = "stage." + id
        group(gid, x, 145, w, 329)
        node(gid+".title", f"{i+1}   {stage['title']}", 0, 0, w, 40, parent=gid,
             hue=hue, fill="#12344A", fill_end="#071929", font=13 if id=="deployment" else 16, weight=700, glow=5,
             ports=vertical_ports(("top","top"),("bottom","bottom")))
        if "hardware" not in stage:
            panel(gid+".panel", 0, 42, w, 266, hue, parent=gid)
            for j, label in enumerate(stage["rows"]):
                node(f"{gid}.item.{j}", label, 12, 51 + j*50, w-24, 42, parent=gid,
                     hue=hue, fill="#092234", fill_end="#051622", font=14,
                     ports=vertical_ports(("in","left"),("out","right")))
            continue
        # Real projected solids sit below editable screen-space labels.
        base_id = "bank." + id
        parts.append(SpatialPart(base_id, kind="group", position=world(x + w*.5, 404)))
        parts.append(SpatialPart(base_id+".plinth", parent=base_id, position=(-76,-77,0),
            size=(152,154,10), material="#17405B", outline=hue,
            finish=ProjectionMaterialParams(.71,.97,tint=hue),
            surface_ports=(SurfacePort("out","top",(.055,.96),hue),
                           SurfacePort("in","top",(.94,.045),hue),
                           SurfacePort("control","front",(.89,.48),GOLD))))
        for j, inset in enumerate((0, 4)):
            routes.append(ProjectedRoute(f"{base_id}.rim-{j}",base_id+".plinth.front",base_id+".plinth.right",
                ((76-inset,-77,7+j),(76-inset,77-inset,7+j),(-76,77-inset,7+j)),
                parent=base_id,color=hue,width=3 if j==0 else 1.4,glow=11 if j==0 else 7,
                end_color="#CDF9FF"))
        parts.append(SpatialPart(base_id+".deck", parent=base_id, position=(-55,-56,10),
            size=(110,112,9), material="#17334F", outline=hue,
            finish=ProjectionMaterialParams(.42,.74,tint=hue)))
        kind = stage["hardware"]
        if kind == "registry":
            for j in range(3):
                parts.append(SpatialPart(base_id+f".layer-{j}", parent=base_id,
                    position=(-45+j*6,-46+j*6,19+j*44), size=(96-j*12,96-j*12,39),
                    rotation=(0,0,5+j*4), material="#412566", outline=hue,
                    finish=ProjectionMaterialParams(.72,.9,opacity=.79,tint=hue),
                    circuits=(CircuitParams("tracks","top",(.16,.18,.65,.59),branches=3,color=hue),)))
        else:
            positions = ((-25,-49,19),(-25,-2,19),(-25,45,19)) if kind == "compute" else (
                ((-42,-46,19),(-30,-8,19),(0,25,19)) if id != "features" else ((-42,-38,19),(-32,9,19))
            )
            for j, pos in enumerate(positions):
                size = (42,43,160-j*9) if kind == "compute" else (50,46,145-j*13)
                parts.append(SpatialPart(base_id+f".rack-{j}", parent=base_id,
                    position=pos, size=size, rotation=(0,0,(-6,3,9)[j]),
                    material=("#3D3284" if kind == "compute" else "#1C526C"), outline=hue,
                    finish=ProjectionMaterialParams(.53,.8,tint=hue),
                    attachments=(
                        SurfaceParams("mark","front",(.08,.69,.84,.24),
                            label="GPU" if kind == "compute" else "", fill="#163351",outline=hue),
                        SurfaceParams("vent","right",(.17,.19,.65,.61),outline=hue,fill_opacity=0,
                            path="M .1 .2 L .9 .2 M .1 .4 L .9 .4 M .1 .6 L .9 .6 M .1 .8 L .9 .8"),
                    ),
                    equipment=EquipmentParams(kind, 4 if kind == "compute" else 3,
                        panel_fill="#2C1760" if kind=="compute" else "#173E56",
                        bay_depth=.12 if kind=="compute" else .075)))
        if id == "data":
            for j, (dx, dy, w2, h2) in enumerate(((21,106,61,76),(91,69,81,92))):
                node(f"{gid}.store.{j}", "", dx, dy, w2, h2, parent=gid, z=755, shape="database",
                     hue=hue, fill="#167CB2", fill_end="#0B2849", glow=6)
        for j, label in enumerate(stage["rows"]):
            start = 216 if len(stage["rows"]) <= 2 else (116 if id == "features" else 146)
            wide = len(stage["rows"]) <= 2
            inset, font = (14, 12) if wide else (24, 13)
            node(f"{gid}.item.{j}", label, inset, start + j*31, w-2*inset, 31, parent=gid,
                 hue=hue, fill="#0C2338", fill_end="#081728", font=font,
                 ports=vertical_ports(("in","left"),("out","right")))

    for i, (left, right) in enumerate(zip(DATA["pipeline"], DATA["pipeline"][1:])):
        src, dst = left["id"], right["id"]
        hue = CYAN if i < 2 or i == 5 else MAGENTA
        kind = "data" if hue == CYAN else "model"
        if src == "sources":
            for j in range(5):
                connect(f"flow.source.{j}", f"stage.sources.item.{j}", "bank.data.plinth.in", hue,
                        source_port="out", target_port="surface", points=((228,217+50*j),(228,409)), kind=kind)
        elif dst == "consumers":
            for j in range(5):
                connect(f"flow.consumer.{j}", "bank.deployment.plinth.out", f"stage.consumers.item.{j}", hue,
                        source_port="surface", target_port="in", points=((1453,409),(1453,217+50*j)), kind=kind)
        else:
            routes.append(ProjectedRoute(f"flow.{src}.{dst}", f"bank.{src}.plinth.out", f"bank.{dst}.plinth.in",
                          (world(left["x"]+left["w"]-4,419,15),world(right["x"]+4,419,15)),
                          color=hue, width=3, glow=8, end_color=hue))
            node(f"flow.arrow.{i}", "", left["x"]+left["w"]-2, 301, 36, 30,
                 shape="path", hue=hue, fill=hue, glow=6, border=.65,
                 path="M .03 .43 L .65 .43 L .65 .24 L .98 .50 L .65 .76 L .65 .57 L .03 .57 Z")

    group("governance", 48, 501, 1576, 81)
    panel("governance.back", 0, 0, 1576, 81, GOLD, parent="governance")
    node("governance.title", "ORCHESTRATION &\nGOVERNANCE", 12, 12, 228, 57,
         parent="governance", hue=GOLD, fill="#1E2D3E", font=18, weight=700,
         ports=vertical_ports(("bottom","bottom"),))
    for i, (id, title, caption) in enumerate(DATA["governance"]):
        x = 245 + i*263
        node("governance."+id, title+"\n"+caption, x, 11, 251, 57, parent="governance",
             hue=GOLD, fill="#111D2C", font=13,
             ports=vertical_ports(("top","top"),("bottom","bottom")))
        stage = DATA["pipeline"][i+1]["id"]
        connect("control."+id, "bank."+stage+".plinth.control", "governance."+id, GOLD,
                direction="bidirectional", source_port="surface", target_port="top",
                points=((DATA["pipeline"][i+1]["x"]+DATA["pipeline"][i+1]["w"]/2,477),(48+x+125,477)),
                kind="control", width=2.4)
    for id, title, x, w, hue, values in (
        ("infrastructure","Infrastructure (Hybrid Cloud)",70,529,CYAN,DATA["infrastructure"]),
        ("monitoring","Observability & Monitoring",634,967,"#A288FF",DATA["monitoring"]),
    ):
        group(id, x, 627, w, 169)
        panel(id+".platform", 0, 24, w, 139, hue, parent=id, z=839)
        node(id+".base", "", -20, 125, w+40, 65, parent=id, z=838,
             shape="path", path="M 0 .44 L .09 .06 L .91 .06 L 1 .44 L .91 .93 L .09 .93 Z",
             hue=hue, fill="#194C71", fill_end="#0A203B", glow=12, border=2.1)
        node(id+".base.rim", "", -18, 135, w+36, 55, parent=id, z=838,
             shape="path", path="M .003 .42 L .091 .88 L .909 .88 L .997 .42",
             hue=hue, glow=10, border=2, opacity=0)
        node(id+".title", title, 12, 0, min(w-24,353), 39, parent=id, hue=hue,
             font=18, weight=700, glow=5, ports=vertical_ports(("top","top"),))
        for i, (key, label, caption) in enumerate(values):
            span=(w-32)/len(values)
            xx=16+i*span
            node(id+"."+key,label+"\n"+caption,xx,59,span-7,73,parent=id,
                 hue=hue,fill="#0B2137",fill_end="#091725",font=13)
            icon_hue = "#FFD06C" if key=="aws" else "#FF7292" if key=="drift" else GREEN if id=="monitoring" else CYAN
            node(id+".icon."+key,"",xx+(span-47)/2,43,40,33,parent=id,
                 hue=icon_hue,shape="path",opacity=0,border=2.6,glow=5,path=DATA["icons"][key])
        source = "governance.workflow" if id == "infrastructure" else "governance.validation"
        connect("observe."+id,source,id+".title",GREEN,dashed=True,source_port="bottom",
                target_port="top",points=((x+w*.25,611),(x+12+min(w-24,353)*.5,611)),
                kind="monitoring",width=2)
    for i, item in enumerate(DATA["governance"]):
        xx = 48+245+i*263+251*.5
        connect(f"observe.fabric.{i}", "monitoring.title", "governance."+item[0], GREEN, dashed=True,
                source_port="top",target_port="bottom",points=((822,605),(xx,605)),kind="monitoring",width=1.25)

    node("kpi.title","PLATFORM\nKPIs",20,823,156,100,hue=CYAN,fill="#0D2D41",
         fill_end="#081928",font=19,weight=700,glow=5)
    for i, kpi in enumerate(DATA["kpis"]):
        id="kpi."+kpi["id"]
        x=187+i*294
        group(id,x,823,282,100)
        panel(id+".card",0,0,282,100,CYAN,parent=id)
        text(id+".title",kpi["title"],6,4,164,30,parent=id,font=13)
        text(id+".value",kpi["display"],4,32,160,39,parent=id,font=21,weight=700,
             metadata={"value":kpi["value"]})
        text(id+".delta",kpi["change"],9,65,142,30,parent=id,font=14,color=GREEN,weight=700)
        values=kpi["trend"]
        node(id+".area","",157,33,111,52,parent=id,z=888,shape="path",
             path=chart_path(values,True),fill="#1AB99C",fill_end="#092435",
             hue="#1AB99C",border=0,opacity=.4)
        node(id+".trend","",157,33,111,52,parent=id,z=889,shape="path",
             path=chart_path(values),hue="#35FFE0",border=2,opacity=0,
             metadata={"values":values})
    emitters=tuple(ProjectionEmitterParams(position,radius,stage["color"],strength,"bank."+stage["id"])
                   for stage in DATA["pipeline"] if "hardware" in stage
                   for position,radius,strength in (((25,-13,74),145,.85),((62,50,136),132,.7)))
    camera=ProjectionParams(azimuth=45,elevation=28,zoom=1.01,occlusion="opaque",layer=475,layer_step=.65,
        lighting=ProjectionLightParams((.68,.29,1),.34,.66,emitters))
    projected=ProjectScene(parts,camera,routes=routes)
    return Diagram(nodes+projected["nodes"],edges+projected["edges"],id="enterprise-ai-platform",
        title=DATA["title"],metadata={"projectionCamera":json.loads(json.dumps(asdict(camera))),"kpis":DATA["kpis"],
        "kpi_source":"Illustrative reference values and authored example trends"},
        ThemeParams=ThemeParams(mode="neon",background="#050F1E",font_family="Arial, sans-serif"),
        EditorParams=EditorParams(height=1210,minimap=False,grid_visible=False))


if __name__ == "__main__":
    out=Path(sys.argv[1] if len(sys.argv)>1 else "enterprise-ai-platform-output")
    out.mkdir(parents=True,exist_ok=True)
    doc=build()
    Save(doc,out/"enterprise.diagram.json")
    assert Open(out/"enterprise.diagram.json")==doc
    code=Code(doc)
    (out/"reconstructed.py").write_text(code,encoding="utf-8")
    scope={}
    exec(code,scope)
    assert scope["diagram"]==doc
    Export(doc,out/"enterprise.html")
    Export(doc,out/"enterprise.pptx")
    print(len(doc["nodes"]),len(doc["edges"]))
