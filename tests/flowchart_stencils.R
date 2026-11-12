library(DiagramEngine)
out <- commandArgs(TRUE)[[1]]
d <- Open(file.path(out,"stencils-python.json"))
code <- file.path(out,"stencils-python.R")
env <- new.env();sys.source(code,env)
stopifnot(isTRUE(all.equal(env$diagram,d,tolerance=0)),1/env$diagram$nodes[[1]]$metadata$zero==-Inf)
for(mode in c("concise","complete")){
  env <- new.env();eval(parse(text=Code(d,mode=mode)),env)
  stopifnot(isTRUE(all.equal(env$diagram,d,tolerance=0)))
}
revised <- ReplaceShape(d,"input-output","off-page")
stopifnot(isTRUE(all.equal(d$edges,revised$edges,tolerance=0)),revised$nodes[[2]]$NodeParams$shape=="off-page")
d <- Update(d,ThemeParams=ThemeParams(mode="paper"))
Save(d,file.path(out,"stencils-r.json"));Export(d,file.path(out,"stencils-r.html"));Export(d,file.path(out,"stencils-r.pptx"))
cat("Six flowchart stencils: installed R reconstruction, attached replacement and native export\n")
