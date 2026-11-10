.libPaths(c(Sys.getenv("DIAGRAMENGINE_R_LIBRARY"),.libPaths()))
library(DiagramEngine)
e <- Sys.getenv("DIAGRAMENGINE_EVIDENCE")
d <- Open(file.path(e,"compound-input.json"));original <- d
out <- Arrange(d)
stopifnot(isTRUE(all.equal(d,original,tolerance=0)),isTRUE(all.equal(out$metadata,d$metadata,tolerance=0)),identical(lapply(out$nodes,`[[`,"id"),lapply(d$nodes,`[[`,"id")))
python <- Open(file.path(e,"compound-python.json"));stopifnot(isTRUE(all.equal(out,python,tolerance=0,check.attributes=FALSE)))
for(direction in c("LR","RL","TB","BT")){x <- Arrange(d,LayoutParams=LayoutParams(algorithm="elk-layered",direction=direction));stopifnot(x$LayoutParams$direction==direction)}
fixed <- Arrange(d,fixed=list(1));stopifnot(isTRUE(all.equal(fixed$nodes[[3]],d$nodes[[3]],tolerance=0)))
for(mode in c("concise","complete")){env <- new.env();eval(parse(text=Code(out,mode=mode)),env);stopifnot(isTRUE(all.equal(env$diagram,out,tolerance=0,check.attributes=FALSE)))}
Save(out,file.path(e,"compound-r.json"));Export(d,file.path(e,"compound-r.html"));Export(out,file.path(e,"compound-arranged-r.html"))
cat("Installed R compound layout: input immutability, typed IDs, four directions, exact Python parity, anchors, both code modes PASS\n")
