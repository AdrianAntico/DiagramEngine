library(DiagramEngine)
root <- Sys.getenv("DIAGRAMENGINE_EVIDENCE")
stopifnot(nzchar(root),dir.exists(root))
prepared <- function(dx=0,dy=0) Diagram(list(
 Node(1,"Prepared",NodeParams=NodeParams(x=400+dx,y=300+dy,width=180,height=90)),
 Node("1","Reviewed",NodeParams=NodeParams(x=800+dx,y=480+dy,width=180,height=90))),
 list(Edge("supplied",1,"1","Prepared reference",EdgeParams=EdgeParams(routing="orthogonal"))),
 id="publication-origin",metadata=list(zero=-0.0,ulp=1.0000000000000002))
for(name in c("base","shifted","negative")){
 d <- switch(name,base=prepared(),shifted=prepared(10000,-4000),negative=prepared(-10000,8000))
 file <- file.path(root,paste0(name,"-r.pptx"))
 Export(d,file)
 reopened <- Open(file.path(root,paste0(name,"-r.diagram.json")))
 stopifnot(isTRUE(all.equal(d,reopened,tolerance=0)),identical(1/reopened$metadata$zero,-Inf),reopened$metadata$ulp==1.0000000000000002)
}
tiny <- Diagram(list(Node("tiny","",NodeParams=NodeParams(x=10000,y=10000,width=36,height=30))))
Export(tiny,file.path(root,"tiny-r.pptx"))
wide <- Diagram(list(Node("a","A",NodeParams=NodeParams(x=0,y=0)),Node("b","B",NodeParams=NodeParams(x=10000,y=0))))
stopifnot(inherits(try(Export(wide,file.path(root,"too-wide-r.pptx")),silent=TRUE),"try-error"),!file.exists(file.path(root,"too-wide-r.pptx")))
cat("R native publication preserves translated values and refuses genuinely excessive extent\n")
