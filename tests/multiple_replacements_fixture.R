library(DiagramEngine)
root <- Sys.getenv("DIAGRAMENGINE_EVIDENCE")
d <- Open(file.path(root,"branch-original.json"))
edge <- function(id,source,target,label) Edge(id,source,target,label,
  EdgeParams=EdgeParams(routing="orthogonal",source_port="out",target_port="in"))
after <- Update(d,edges=list(
  edge("branch-technical","entry",1L,"Technical path"),
  edge("branch-quality","entry","1","Quality path"),
  edge("join-technical",1L,"archive","Technical result"),
  edge("join-quality","1","archive","Quality result")),remove_edges=list(4L,"4"))
stopifnot(isTRUE(all.equal(after,Open(file.path(root,"branch-planned.json")),tolerance=0)),
          identical(1/after$edges[[1]]$metadata$zero,-Inf),
          identical(after$edges[[1]]$metadata$ulp,1.0000000000000002))
Export(d,file.path(root,"branch-r.html"))
