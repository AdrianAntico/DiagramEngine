library(DiagramEngine)

output <- function(name="out",side="right") Port(name,side=side,direction="output",value_type="Observation")
input_port <- function(name="in",side="left") Port(name,side=side,direction="input",value_type="Observation")
group <- function(id,label,x,y,w,h) Node(id,label,NodeParams=NodeParams(x=x,y=y,width=w,height=h,shape="group"))

diagram <- Diagram(
 id="coastal-observations", title="Coastal observation network",
 nodes=list(
  group("sources","01  Collect",0,95,248,350),
  group("processing","02  Review",294,54,314,430),
  group("publication","03  Publish",654,95,262,350),
  Node(1,"Buoy telemetry",ports=list(output()),
       NodeParams=NodeParams(x=24,y=66,width=200,height=74,shape="database",parent="sources"),
       NodeStyleParams=NodeStyleParams(fill="#6B481F",border_color="#CF9A5C",color="#FFFFFF",
                                       shadow=FALSE,font_size=15),
       metadata=list(series="supplied",numerical_witness=list(-0.0,1.0000000000000002))),
  Node("1","Archived samples",ports=list(output()),
       NodeParams=NodeParams(x=24,y=210,width=200,height=82,parent="sources")),
  Node("decode","Decode and align",ports=list(input_port(),output(side="bottom")),
       NodeParams=NodeParams(x=30,y=68,width=252,height=112,parent="processing"),
       NodeContentParams=NodeContentParams(kind="service",details="UTC and station key\nSource bytes retained")),
  Node("review","Observer review",ports=list(input_port(),input_port("decoded","top"),output()),
       NodeParams=NodeParams(x=30,y=250,width=252,height=96,shape="diamond",parent="processing")),
  Node("reader","Read-only explorer",ports=list(input_port()),
       NodeParams=NodeParams(x=24,y=64,width=214,height=78,parent="publication")),
  Node("snapshot","Released snapshot",ports=list(input_port()),
       NodeParams=NodeParams(x=24,y=207,width=214,height=102,parent="publication"),
       NodeContentParams=NodeContentParams(kind="service",details="Provenance manifest")),
  Node("note","Published records keep the station key, source revision and review decision.",
       NodeParams=NodeParams(x=0,y=516,width=916,height=62,shape="note"))
 ),
 edges=list(
  Edge("stream",1,"decode",EdgeParams=EdgeParams(
       routing="orthogonal",source_port="out",target_port="in",waypoints=list(c(257,198),c(257,178)))),
  Edge("archive","1","review",EdgeParams=EdgeParams(
       routing="orthogonal",source_port="out",target_port="in")),
  Edge("observations","decode","review","Prepared observations",
       EdgeParams=EdgeParams(routing="orthogonal",source_port="out",target_port="decoded")),
  Edge("browse","review","reader",EdgeParams=EdgeParams(
       routing="orthogonal",source_port="out",target_port="in")),
  Edge("publish","review","snapshot",EdgeParams=EdgeParams(
       routing="orthogonal",source_port="out",target_port="in"))
 ),
 metadata=list(board="illustrative observation pipeline",exact_precision=1.0000000000000002)
)

paper <- DesignParams(
 theme=ThemeParams(mode="executive",font_family="Arial"),
 node_style=NodeStyleParams(fill="#FFFFFF",fill_end="#DBE8F6",border_color="#6886A6",
                            color="#18354B",shadow=FALSE,font_size=16,font_weight=700),
 group_style=NodeStyleParams(fill="#E8EFF7",border_color="#8CA4BC",color="#17283E",
                             border_width=1.25,font_size=18,font_weight=700,shadow=FALSE),
 note_style=NodeStyleParams(fill="#FFF3D8",border_color="#C4A165",color="#533E1B",
                            font_size=15,shadow=FALSE),
 technical_style=NodeStyleParams(fill="#E3ECF7",fill_end="#EDF8F9",border_color="#678FA2",
                                 color="#18354B",font_size=15,shadow=FALSE),
 edge_style=EdgeStyleParams(color="#315879",width=2.4,font_family="Arial",font_size=13)
)
night <- DesignParams(
 theme=ThemeParams(mode="hud",font_family="Arial"),
 node_style=NodeStyleParams(fill="#153D41",fill_end="#102A30",border_color="#59A99D",
                            color="#EDFAEF",shadow=FALSE,font_size=16,font_weight=700),
 group_style=NodeStyleParams(fill="#152C32",border_color="#3C666C",color="#DDF5F1",
                             border_width=1.25,font_size=18,font_weight=700,shadow=FALSE),
 note_style=NodeStyleParams(fill="#203C3D",border_color="#5F9790",color="#E6F9EC",
                            font_size=15,shadow=FALSE),
 technical_style=NodeStyleParams(fill="#23454B",fill_end="#152B33",border_color="#71B4A3",
                                 color="#EDFAEF",font_size=15,shadow=FALSE),
 edge_style=EdgeStyleParams(color="#9BDECB",width=2.4,font_family="Arial",font_size=13)
)
args <- commandArgs(trailingOnly=TRUE)
folder <- if(length(args))args[[1]] else getwd()
dir.create(folder,recursive=TRUE,showWarnings=FALSE)
Save(diagram,file.path(folder,"source.json"))
for(name in c("paper","night")) {
 variant <- Restyle(diagram,get(name),preserve_nodes=list(1))
 Save(variant,file.path(folder,paste0(name,".json")))
 Export(variant,file.path(folder,paste0(name,".html")),mode="reader")
 Export(variant,file.path(folder,paste0(name,".pptx")))
}
cat(normalizePath(folder),"\n")
