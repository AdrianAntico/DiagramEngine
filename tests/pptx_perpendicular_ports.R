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
