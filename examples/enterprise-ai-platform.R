# Author the Enterprise AI Platform Architecture with installed DiagramEngine.
library(DiagramEngine)

args <- commandArgs(TRUE)
script <- sub("^--file=", "", grep("^--file=", commandArgs(), value=TRUE)[[1]])
data <- jsonlite::fromJSON(file.path(dirname(script), "enterprise-ai-platform.json"), simplifyVector=FALSE)
cyan <- "#56E9FF"; magenta <- "#F478F4"; gold <- "#FFCD6A"; green <- "#76F4AD"
ink <- "#091A2B"; white <- "#EAF7FF"

chart_path <- function(values, area=FALSE){
 values <- unlist(values)
 lo <- min(values); hi <- max(values)
 i <- seq_along(values)-1
 points <- paste(sprintf("%s %.6f %.6f",ifelse(i==0,"M","L"),i/(length(values)-1),
                         .12+.76*(hi-values)/(hi-lo)),collapse=" ")
 paste0(points,if(area)" L 1 1 L 0 1 Z" else "")
}

build <- function(){
 nodes <- edges <- parts <- routes <- list()
 node <- function(id,label,x,y,w,h,parent=NULL,z=900,shape="roundrect",
                  hue=cyan,fill=ink,color=white,font=15,weight=600,border=.8,
                  opacity=1,glow=0,path="",metadata=NULL,ports=list(),...){
  nodes[[length(nodes)+1]] <<- Node(id,label,
   NodeParams=NodeParams(x=x,y=y,width=w,height=h,shape=shape,parent=parent,z_index=z,path=path),
   NodeStyleParams=NodeStyleParams(fill=fill,color=color,border_color=hue,border_width=border,
    font_size=font,font_weight=weight,fill_opacity=opacity,shadow=FALSE,glow_color=hue,glow_radius=glow,...),
   metadata=metadata,ports=ports)
  invisible(id)
 }
 text <- function(id,label,x,y,w,h,...)
  node(id,label,x,y,w,h,shape="rectangle",border=0,opacity=0,...)
 group <- function(id,x,y,w,h)
  node(id,"",x,y,w,h,shape="group",z=-350,border=0,opacity=0)
 connect <- function(id,source,target,hue,dashed=FALSE,direction="directed",source_port=NULL,
                     target_port=NULL,points=list(),kind="data",width=2.2,arrowhead="triangle"){
  edges[[length(edges)+1]] <<- Edge(id,source,target,
   EdgeParams=EdgeParams(direction=direction,routing="straight",arrowhead=arrowhead,source_port=source_port,
    target_port=target_port,waypoints=points,z_index=830,arrow_size=6),
   EdgeStyleParams=EdgeStyleParams(color=hue,width=width,dash=if(dashed)"dashed" else "solid",
    glow_color=hue,glow_radius=6),metadata=list(flow=kind))
 }
 panel <- function(id,x,y,w,h,hue,parent=NULL,z=840)
  node(id,"",x,y,w,h,parent=parent,z=z,hue=hue,glow=6,fill="#17354D",fill_end="#071727",radius=14)
 ports <- function(...) lapply(list(...),function(item) Port(item[[1]],side=item[[2]]))
 part <- function(...) parts[[length(parts)+1]] <<- SpatialPart(...)
 route <- function(...) routes[[length(routes)+1]] <<- ProjectedRoute(...)

 node("canvas","",0,0,1672,941,z=-900,shape="rectangle",fill="#0B203C",border=0,fill_end="#050F1E",
      pattern_path="M 0 .5 L .5 0 L 1 .5 L .5 1 L 0 .5",
      pattern_size=105,pattern_color="#285578",pattern_opacity=.32)
 node("brand","",32,21,64,62,shape="path",hue=cyan,fill=cyan,border=0,
      path="M 0 .22 L .5 0 L 1 .22 L .5 .44 Z M 0 .5 L .5 .72 L 1 .5 L 1 .62 L .5 .84 L 0 .62 Z M 0 .69 L .5 .91 L 1 .69 L 1 .78 L .5 1 L 0 .78 Z")
 text("title",data$title,92,9,760,52,font=38,weight=700)
 text("subtitle","Data  \u2192  Features  \u2192  Training  \u2192  Registry  \u2192  Deployment  \u2192  Monitoring",
      102,57,765,34,font=19,color=cyan,weight=700)
 panel("legend",1040,12,602,108,cyan)
 for(i in 0:3){
  label <- c("DATA FLOW","MODEL FLOW","CONTROL / METADATA","MONITORING / LOGS")[i+1]
  hue <- c(cyan,magenta,gold,green)[i+1]
  node(paste0("legend.line.",i),"",1062,26+19*i,72,30,shape="path",
       path="M 0 .15 L .95 .15 M .82 .04 L .95 .15 L .82 .26",hue=hue,border=2,opacity=0)
  text(paste0("legend.text.",i),label,1142,17+19*i,201,30,font=12,color=hue)
 }
 for(i in 0:3){
  label <- c("COMPUTE","STORAGE","SERVICE","PLATFORM")[i+1]
  hue <- c(cyan,"#68B7FF",magenta,"#39FFD5")[i+1]
  x <- 1355+136*(i%%2); y <- 24+40*(i%/%2)
  node(paste0("legend.shape.",i),"",x,y,38,32,shape=if(i==1)"database" else "diamond",
       fill="#17405D",hue=hue,glow=3)
  text(paste0("legend.kind.",i),label,x+37,y,90,32,font=11)
 }

 world <- function(x,y,z=0){
  along <- (y+.882947592858927*z)/(.4694715627858908*1.01)
  across <- x/1.01
  c((along-across)*.7071067811865476,(along+across)*.7071067811865476,z)
 }
 projected_base <- function(id,x,y,w,hue){
  part(id,kind="group",position=world(x,y))
  for(spec in list(list("shell",0,w,92,12,"#193D68"),
    list("trim",12,w-18,82,4,"#316589"),list("deck",16,w-35,68,9,"#122B44"))){
   span <- spec[[3]]; depth <- spec[[4]]
   part(paste0(id,".",spec[[1]]),parent=id,rotation=c(0,0,44.6),
        position=c(-.712026*depth/2+.702153*span/2,-.702153*depth/2-.712026*span/2,spec[[2]]),
        size=c(depth,span,spec[[5]]),material=spec[[6]],outline=hue,
        finish=ProjectionMaterialParams(reflection = .64,rim = .92,tint=hue))
  }
  route(paste0(id,".light"),paste0(id,".shell.front"),paste0(id,".shell.right"),
        list(c(92,0,9),c(92,w,9),c(0,w,9)),parent=paste0(id,".shell"),
        color=hue,width=2.5,glow=8,end_color="#C6F3FF")
 }
 for(i in seq_along(data$pipeline)){
  stage <- data$pipeline[[i]]
  id <- stage$id; x <- stage$x; w <- stage$w; hue <- stage$color
  gid <- paste0("stage.",id)
  group(gid,x,145,w,329)
  node(paste0(gid,".title"),paste0(i,"   ",stage$title),0,0,w,40,parent=gid,
       hue=hue,fill="#12344A",fill_end="#071929",font=if(id=="deployment")13 else 16,weight=700,glow=5,
       ports=ports(c("top","top"),c("bottom","bottom")))
  if(is.null(stage$hardware)){
   panel(paste0(gid,".panel"),0,42,w,266,hue,parent=gid)
   for(j in seq_along(stage$rows)-1)
    node(paste0(gid,".item.",j),stage$rows[[j+1]],12,51+j*50,w-24,42,parent=gid,
         hue=hue,fill="#092234",fill_end="#051622",font=14,ports=ports(c("in","left"),c("out","right")))
   next
  }
  base <- paste0("bank.",id)
  part(base,kind="group",position=world(x+w*.5,404))
  part(paste0(base,".plinth"),parent=base,position=c(-76,-77,0),size=c(152,154,10),
       material="#245987",outline=hue,finish=ProjectionMaterialParams(reflection = .71,rim = .97,tint=hue),
       surface_ports=list(SurfacePort("out","top",c(.055,.96),hue),SurfacePort("in","top",c(.94,.045),hue),
                          SurfacePort("control","front",c(.89,.48),gold)))
  for(j in 0:1){
   inset <- 4*j
   route(paste0(base,".rim-",j),paste0(base,".plinth.front"),paste0(base,".plinth.right"),
         list(c(76-inset,-77,7+j),c(76-inset,77-inset,7+j),c(-76,77-inset,7+j)),
         parent=base,color=hue,width=if(j==0)3 else 1.4,glow=if(j==0)11 else 7,end_color="#CDF9FF")
  }
  part(paste0(base,".deck"),parent=base,position=c(-64,-65,10),size=c(128,130,9),
       material="#193D63",outline=hue,finish=ProjectionMaterialParams(reflection = .58,rim = .87,tint=hue),
       circuits=list(CircuitParams(id = "bus",face = "top",rect = c(.05,.05,.9,.9),branches=5,color=hue)))
  part(paste0(base,".glass"),parent=base,position=c(-50,-51,19),size=c(100,102,62),
       material=hue,outline=hue,finish=ProjectionMaterialParams(reflection = .60,rim = .94,opacity=.20,tint=hue))
  kind <- stage$hardware
  part(paste0(base,".skirt"),parent=base,position=c(-73,-74,-11),size=c(146,148,11),
       material="#0C2442",outline=hue,finish=ProjectionMaterialParams(reflection = .52,rim = .84,tint=hue))
  if(kind=="registry"){
   for(j in 0:2)part(paste0(base,".layer-",j),parent=base,position=c(-45+j*6,-46+j*6,19+j*44),
        size=c(96-j*12,96-j*12,39),rotation=c(0,0,5+j*4),material="#702FA1",outline=hue,
        finish=ProjectionMaterialParams(reflection = .72,rim = .9,opacity=.79,tint=hue),
        attachments=list(SurfaceParams(id = "light",face = "front",rect = c(.06,.64,.88,.15),fill="#8C4ADA",outline="#F7A8FF")),
        circuits=list(CircuitParams(id = "tracks",face = "top",rect = c(.16,.18,.65,.59),branches=3,color=hue)))
  }else{
   positions <- if(kind=="compute")list(c(-25,-49,19),c(-25,-2,19),c(-25,45,19)) else
    if(id=="features")list(c(-42,-38,19),c(-32,9,19)) else list(c(-42,-46,19),c(-30,-8,19),c(0,25,19))
   for(j in seq_along(positions)-1){
    size <- if(kind=="compute")c(42,43,160-j*9) else c(50,46,145-j*13)
    part(paste0(base,".rack-",j),parent=base,position=positions[[j+1]],size=size,
         rotation=c(0,0,c(-6,3,9)[j+1]),material=if(kind=="compute")"#4B3594" else "#237BB6",outline=hue,
         finish=ProjectionMaterialParams(reflection = .53,rim = .8,tint=hue),
         attachments=list(
          SurfaceParams(id = "mark",face = "front",rect = c(.08,.69,.84,.24),label=if(kind=="compute")"GPU" else "",
           fill=if(kind=="compute")"#2B225D" else "#163351",outline=hue),
          SurfaceParams(id = "signal",face = "front",rect = c(.13,.18,.74,.46),outline=hue,fill_opacity=0,
           path="M 0 .22 L 1 .22 M 0 .51 L 1 .51 M 0 .80 L 1 .80"),
          SurfaceParams(id = "vent",face = "right",rect = c(.17,.19,.65,.61),outline=hue,fill_opacity=0,
           path="M .1 .2 L .9 .2 M .1 .4 L .9 .4 M .1 .6 L .9 .6 M .1 .8 L .9 .8")),
         equipment=EquipmentParams(kind = kind,bays = if(kind=="compute")4 else 3,
          panel_fill=if(kind=="compute")"#2C1760" else "#173E56",
          bay_depth=if(kind=="compute").12 else .075))
   }
  }
  if(id=="features")
   part(paste0(base,".intake"),parent=base,position=c(-59,-51,19),size=c(15,102,144),
        rotation=c(0,0,-4),material="#165B67",outline="#55FFE2",
        finish=ProjectionMaterialParams(reflection = .53,rim = .92,opacity=.66,tint="#76F9E9"),
        circuits=list(CircuitParams(id = "ingest",face = "right",rect = c(.15,.10,.70,.8),branches=5,color="#64F4EB")))
  if(id=="data"){
   stores <- list(c(21,106,61,76),c(91,69,81,92))
   for(j in 0:1){
    d <- stores[[j+1]]
    node(paste0(gid,".store.",j),"",d[1],d[2],d[3],d[4],parent=gid,z=755,shape="database",
         hue=hue,fill="#1F9DE4",fill_end="#093159",glow=10,
         fill_middle="#0C5BAE",fill_middle_position=.31)
    for(k in 1:2)
     node(paste0(gid,".store.",j,".band.",k),"",d[1],d[2]+d[4]*k/3,d[3],30,
          parent=gid,z=756,shape="path",opacity=0,hue="#5BF4FF",border=1.7,glow=5,
          path="M 0 .04 C .19 .75 .81 .75 1 .04")
   }
  }
  for(j in seq_along(stage$rows)-1){
   start <- if(length(stage$rows)<=2)216 else if(id=="features")116 else 146
   wide <- length(stage$rows)<=2
   inset <- if(wide)14 else 24
   node(paste0(gid,".item.",j),stage$rows[[j+1]],inset,start+j*31,w-2*inset,31,parent=gid,
        hue=hue,fill="#0E3556",fill_end="#081728",font=if(wide)12 else 13,
        opacity=.86,fill_end_opacity=.91,ports=ports(c("in","left"),c("out","right")))
  }
 }

 for(i in 0:5){
  left <- data$pipeline[[i+1]]; right <- data$pipeline[[i+2]]
  src <- left$id; dst <- right$id; hue <- if(i<2||i==5)cyan else magenta
  kind <- if(hue==cyan)"data" else "model"
  if(src=="sources"){
   for(j in 0:4)connect(paste0("flow.source.",j),paste0("stage.sources.item.",j),"bank.data.plinth.in",hue,
       source_port="out",target_port="surface",points=list(c(228,217+50*j),c(228,409)),kind=kind)
  }else if(dst=="consumers"){
   for(j in 0:4)connect(paste0("flow.consumer.",j),"bank.deployment.plinth.out",paste0("stage.consumers.item.",j),hue,
       source_port="surface",target_port="in",points=list(c(1453,409),c(1453,217+50*j)),kind=kind)
  }else{
   route(paste0("flow.",src,".",dst),paste0("bank.",src,".plinth.out"),paste0("bank.",dst,".plinth.in"),
         list(world(left$x+left$w-4,419,15),world(right$x+4,419,15)),color=hue,width=3,glow=8,end_color=hue)
   node(paste0("flow.arrow.",i),"",left$x+left$w-2,301,36,30,shape="path",
        hue=hue,fill=hue,glow=6,border=.65,
        path="M .03 .43 L .65 .43 L .65 .24 L .98 .50 L .65 .76 L .65 .57 L .03 .57 Z")
  }
 }
 group("governance",48,501,1576,81)
 panel("governance.back",0,0,1576,81,gold,parent="governance")
 node("governance.title","ORCHESTRATION &\nGOVERNANCE",12,12,228,57,parent="governance",
      hue=gold,fill="#1E2D3E",font=18,weight=700,ports=ports(c("bottom","bottom")))
 for(i in 0:4){
  spec <- data$governance[[i+1]]
  x <- 245+i*263
  node(paste0("governance.",spec[[1]]),paste0(spec[[2]],"\n",spec[[3]]),x,11,251,57,parent="governance",
       hue=gold,fill="#111D2C",font=13,ports=ports(c("top","top"),c("bottom","bottom")))
  stage <- data$pipeline[[i+2]]
  connect(paste0("control.",spec[[1]]),paste0("bank.",stage$id,".plinth.control"),paste0("governance.",spec[[1]]),
          gold,direction="bidirectional",source_port="surface",target_port="top",
          points=list(c(stage$x+stage$w/2,477),c(48+x+125,477)),kind="control",width=2.4)
 }
 for(spec in list(list("infrastructure","Infrastructure (Hybrid Cloud)",70,529,cyan,data$infrastructure),
                  list("monitoring","Observability & Monitoring",634,967,"#A288FF",data$monitoring))){
  id <- spec[[1]]; title <- spec[[2]]; x <- spec[[3]]; w <- spec[[4]]; hue <- spec[[5]]; values <- spec[[6]]
  group(id,x,627,w,169)
  projected_base(paste0(id,".base"),x+w/2,772,w+42,hue)
  node(paste0(id,".platform"),"",0,24,w,133,parent=id,z=839,hue=hue,glow=10,
       fill="#225781",fill_end="#081B34",opacity=.9,fill_end_opacity=.95,radius=14)
  node(paste0(id,".title"),title,12,0,min(w-24,353),39,parent=id,hue=hue,font=18,weight=700,
       glow=5,ports=ports(c("top","top")))
  for(i in seq_along(values)-1){
   record <- values[[i+1]]
   key <- record[[1]]; label <- record[[2]]; caption <- record[[3]]
   span <- (w-32)/length(values); xx <- 16+i*span
   node(paste0(id,".",key),paste0(label,"\n",caption),xx,59,span-7,73,parent=id,
        hue=hue,fill="#0B2137",fill_end="#091725",font=13)
   icon_hue <- if(key=="aws")"#FFD06C" else if(key=="drift")"#FF7292" else if(id=="monitoring")green else cyan
   node(paste0(id,".icon.",key),"",xx+(span-47)/2,43,40,33,parent=id,hue=icon_hue,
        shape="path",opacity=0,border=2.6,glow=5,path=data$icons[[key]])
  }
  index <- if(id=="infrastructure")0 else 3
  source <- paste0("governance.",data$governance[[index+1]][[1]])
  connect(paste0("observe.",id),source,paste0(id,".title"),green,dashed=TRUE,source_port="bottom",
          target_port="top",points=list(c(48+245+index*263+251*.5,611),c(x+12+min(w-24,353)*.5,611)),kind="monitoring",width=2)
 }
 for(i in 0:4){
  item <- data$governance[[i+1]]
  xx <- 48+245+i*263+251*.5
  connect(paste0("observe.fabric.",i),"monitoring.title",paste0("governance.",item[[1]]),green,
          dashed=TRUE,source_port="top",target_port="bottom",points=list(c(822,605),c(xx,605)),kind="monitoring",width=1.25)
 }
 node("kpi.title","PLATFORM\nKPIs",20,823,156,100,hue=cyan,fill="#0D2D41",
      fill_end="#081928",font=19,weight=700,glow=5)
 for(i in seq_along(data$kpis)-1){
  kpi <- data$kpis[[i+1]]
  id <- paste0("kpi.",kpi$id); x <- 187+i*294
  group(id,x,823,282,100)
  panel(paste0(id,".card"),0,0,282,100,cyan,parent=id)
  text(paste0(id,".title"),kpi$title,4,4,173,30,parent=id,font=13)
  text(paste0(id,".value"),kpi$display,4,32,160,42,parent=id,font=24,weight=700,
       metadata=list(value=kpi$value))
  text(paste0(id,".delta"),kpi$change,9,65,142,30,parent=id,font=14,color=green,weight=700)
  node(paste0(id,".area"),"",157,33,111,52,parent=id,z=888,shape="path",
       path=chart_path(kpi$trend,TRUE),fill="#1AB99C",fill_end="#092435",hue="#1AB99C",border=0,opacity=.4)
  node(paste0(id,".trend"),"",157,33,111,52,parent=id,z=889,shape="path",path=chart_path(kpi$trend),
       hue="#35FFE0",border=2.6,glow=4,opacity=0,metadata=list(values=kpi$trend))
 }
 emitters <- list()
 for(stage in Filter(function(stage)!is.null(stage$hardware),data$pipeline)){
  parent <- paste0("bank.",stage$id)
  emitters <- c(emitters,list(ProjectionEmitterParams(position = c(25,-13,74),radius = 145,color = stage$color,intensity = .85,parent = parent),
                             ProjectionEmitterParams(position = c(62,50,136),radius = 132,color = stage$color,intensity = .7,parent = parent)))
 }
 camera <- ProjectionParams(azimuth=45,elevation=28,zoom=1.01,occlusion="opaque",layer=475,layer_step=.65,
  lighting=ProjectionLightParams(direction = c(.58,.45,1),ambient = .31,diffuse = .69,emitters = emitters,
   shadow = ProjectionShadowParams(opacity=.52,layer=-400)))
 projected <- ProjectScene(parts,camera,routes=routes)
 Diagram(c(nodes,projected$nodes),c(edges,projected$edges),id="enterprise-ai-platform",title=data$title,
  metadata=list(projectionCamera=unclass(camera),kpis=data$kpis,
   kpi_source="Illustrative reference values and authored example trends"),
  ThemeParams=ThemeParams(mode="neon",background="#050F1E",font_family="Arial, sans-serif"),
  EditorParams=EditorParams(height=1210,minimap=FALSE,grid_visible=FALSE))
}

out <- if(length(args))args[[1]] else "enterprise-ai-platform-output"
dir.create(out,recursive=TRUE,showWarnings=FALSE)
doc <- build()
path <- file.path(out,"enterprise.diagram.json")
Save(doc,path)
stopifnot(isTRUE(all.equal(Open(path),doc,tolerance=0)))
code <- Code(doc,language="r")
writeLines(code,file.path(out,"reconstructed.R"),useBytes=TRUE)
scope <- new.env()
sys.source(file.path(out,"reconstructed.R"),scope)
stopifnot(isTRUE(all.equal(scope$diagram,doc,tolerance=0)))
Export(doc,file.path(out,"enterprise.html"))
Export(doc,file.path(out,"enterprise.pptx"))
cat(length(doc$nodes),length(doc$edges),"\n")
