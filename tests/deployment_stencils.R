library(DiagramEngine)
root <- commandArgs(TRUE)[[1]]
source <- Open(file.path(root,"deployment.json"))
d <- Update(source,ThemeParams=ThemeParams(mode="paper"))
for (type in c("drawio","mermaid","dot")) {
    file <- file.path(root,paste0("deployment-r.",type))
    Export(d,file)
    stopifnot(isTRUE(all.equal(d,Import(file),tolerance=0)))
    external <- Import(file,preserve=FALSE)
    stopifnot(length(external$nodes)==4L,length(external$edges)==3L)
}
env <- new.env(); eval(parse(text=Code(d)),env)
stopifnot(isTRUE(all.equal(env$diagram,d,tolerance=0)),
          identical(1/env$diagram$nodes[[1]]$metadata$zero,-Inf),
          identical(env$diagram$nodes[[1]]$metadata$ulp,1.0000000000000002))
Export(d,file.path(root,"deployment-r.html"))
Export(d,file.path(root,"deployment-r.pptx"))
cat("Installed R: literal imports, exact companions, reconstruction and PowerPoint export passed\n")
