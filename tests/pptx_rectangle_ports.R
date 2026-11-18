library(DiagramEngine)
args <- commandArgs(trailingOnly=TRUE)
target <- if(length(args))args[[1]] else tempfile(fileext=".pptx")
nodes <- list(Node("controller","Controller",NodeParams=NodeParams(shape="rectangle",x=20,y=30,width=180,height=200),
                   ports=list(Port("commands",side="right",offset=.2),Port("health",side="right",offset=.8),
                              Port("return",side="left"),Port("sync",side="top",offset=.25))),
              Node("motor","Drive control",NodeParams=NodeParams(shape="rectangle",x=400,y=30,width=140,height=80)),
              Node("log","Status monitor",NodeParams=NodeParams(shape="rectangle",x=400,y=150,width=140,height=80)))
edges <- list(Edge("control","controller","motor",EdgeParams=EdgeParams(routing="straight",source_port="commands"),
                   EdgeStyleParams=EdgeStyleParams(color="#D12765",width=4)),
              Edge("status","controller","log",EdgeParams=EdgeParams(routing="straight",source_port="health"),
                   EdgeStyleParams=EdgeStyleParams(color="#126AB0",width=4)))
d <- Diagram(nodes,edges,id="dual-output")
Export(d,target)
xml <- paste(readLines(unz(target,"ppt/slides/slide1.xml"),warn=FALSE),collapse="")
stopifnot(lengths(regmatches(xml,gregexpr('<a:cxn ang=',xml,fixed=TRUE)))==7L,
          grepl('<a:stCxn id="2" idx="4"/>',xml,fixed=TRUE),
          grepl('<a:stCxn id="2" idx="5"/>',xml,fixed=TRUE),
          grepl('<a:gd name="cy4" fmla="*/ h 20000 100000"/>',xml,fixed=TRUE),
          grepl('<a:gd name="cx6" fmla="*/ w 25000 100000"/>',xml,fixed=TRUE))
