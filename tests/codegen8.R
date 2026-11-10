.libPaths(c(Sys.getenv("DIAGRAMENGINE_R_LIBRARY"),.libPaths()));library(DiagramEngine)
d <- Diagram(lapply(1:150,function(i)Node(paste0("n",i),metadata=list(zero=-0,ulp=1.0000000000000002))),lapply(1:149,function(i)Edge(paste0("e",i),paste0("n",i),paste0("n",i+1))),id="codegen8")
for(mode in c("concise","complete")){text <- Code(d,mode=mode);stopifnot(grepl("diagram_nodes <- vector",text,fixed=TRUE));env <- new.env();eval(parse(text=text),env);stopifnot(isTRUE(all.equal(env$diagram,d,tolerance=0)),identical(writeBin(env$diagram$nodes[[1]]$metadata$zero,raw(),size=8),writeBin(-0,raw(),size=8)))}
cat("Incremental large R source reconstructs exact native values in both modes PASS\n")
