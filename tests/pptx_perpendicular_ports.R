# An installed R consumer can run this script with an optional export directory.
library(DiagramEngine)
equipment <- function(id, label, x, y, side) {
  Node(id, label, NodeParams=NodeParams(x=x,y=y,width=100,height=60,parent="review"),
       ports=list(Port("link",side=side)))
}
connection <- function(id, source, target, pins, color) {
  Edge(id,source,target,EdgeParams=EdgeParams(routing="straight",source_port="link",
       target_port="link",waypoints=lapply(pins,as.list)),EdgeStyleParams=EdgeStyleParams(color=color,width=4))
}
d <- Diagram(list(
  Node("review","Design review",NodeParams=NodeParams(x=0,y=0,width=820,height=345,shape="group")),
  equipment("change","Change request",20,50,"right"), equipment("approve","Approval",300,240,"top"),
  equipment("release","Release",440,50,"bottom"), equipment("audit","Audit record",685,210,"left")),
  list(connection("decision","change","approve",list(c(225,80),c(225,185),c(350,185)),"#D12765"),
       connection("record","release","audit",list(c(490,175),c(650,175),c(650,240)),"#126AB0")),
  id="perpendicular-review")
args <- commandArgs(trailingOnly=TRUE)
out <- if(length(args))args[[1]] else tempdir()
for (legs in c(4L,2L)) {
  if (legs==2L) {
    d$edges[[1]]$EdgeParams$waypoints <- list(list(350,80))
    d$edges[[2]]$EdgeParams$waypoints <- list(list(490,240))
  }
  path <- file.path(out,paste0("r-elbows-",legs,".pptx"))
  Export(d,path)
  xml <- paste(readLines(unz(path,"ppt/slides/slide1.xml"),warn=FALSE),collapse="")
  preset <- paste0('<a:prstGeom prst="bentConnector',legs,'">')
  stopifnot(lengths(regmatches(xml,gregexpr(preset,xml,fixed=TRUE)))==2L)
  stopifnot(grepl('idx="3"/><a:endCxn',xml,fixed=TRUE),grepl('idx="2"/><a:endCxn',xml,fixed=TRUE))
  if (legs==4L) stopifnot(all(vapply(c(45652,65625,50000,82051),function(value)
    grepl(paste0('fmla="val ',value,'"'),xml,fixed=TRUE),logical(1))))
  else stopifnot(lengths(regmatches(xml,gregexpr(paste0(preset,"<a:avLst/>"),xml,fixed=TRUE)))==2L)
}

card <- function(id,label,x,y,ports=list(),width=100,height=60) {
  Node(id,label,NodeParams=NodeParams(x=x,y=y,width=width,height=height),ports=ports)
}
offset <- Diagram(list(
  card(1,"Intake",0,50,list(Port("send",side="right"))),
  card("1","Warehouse",400,190,list(Port("receive",side="left"))),
  card("control","Replica",215,115,width=70,height=70),
  card("collect","Collect",610,0,list(Port("send",side="bottom"))),
  card("archive","Archive",750,360,list(Port("receive",side="top"))),
  card("record","Audit",695,175,width=70,height=70)
),list(
  Edge(1,1,"1",EdgeParams=EdgeParams(routing="orthogonal",source_port="send",target_port="receive"),
       EdgeStyleParams=EdgeStyleParams(color="#D12765",width=4)),
  Edge("1","collect","archive",EdgeParams=EdgeParams(routing="orthogonal",source_port="send",target_port="receive"),
       EdgeStyleParams=EdgeStyleParams(color="#126AB0",width=4))
),id="offset-corridors")
path <- file.path(out,"r-offset-corridors.pptx")
Export(offset,path)
xml <- paste(readLines(unz(path,"ppt/slides/slide1.xml"),warn=FALSE),collapse="")
needle <- '<a:prstGeom prst="bentConnector3"><a:avLst><a:gd name="adj1" fmla="val 35500"/>'
stopifnot(lengths(regmatches(xml,gregexpr(needle,xml,fixed=TRUE)))==2L)

sides <- c("top","left","bottom","right")
loops <- Diagram(Map(function(side,x,y){
  card(side,side,x,y,list(Port("out",side=side,offset=.75),Port("back",side=side,offset=.25)),
       width=180,height=120)
},sides,c(360,0,360,720),c(0,180,400,180)), lapply(sides,function(side){
  Edge(side,side,side,EdgeParams=EdgeParams(routing="orthogonal",source_port="out",target_port="back"))
}))
path <- file.path(out,"r-exterior-loops.pptx")
Export(loops,path)
xml <- paste(readLines(unz(path,"ppt/slides/slide1.xml"),warn=FALSE),collapse="")
presentation <- paste(readLines(unz(path,"ppt/presentation.xml"),warn=FALSE),collapse="")
count <- function(pattern)lengths(regmatches(xml,gregexpr(pattern,xml,fixed=TRUE)))
stopifnot(count('name="adj1" fmla="val -11200000"')==2L,
          count('name="adj1" fmla="val 11200000"')==2L,
          count('<a:ext cx="2381"')==4L,
          grepl('<p:sldSz cx="9677400" cy="6057900"',presentation,fixed=TRUE))
