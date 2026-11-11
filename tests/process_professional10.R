library(DiagramEngine)
out <- commandArgs(TRUE)[[1]]
read <- function(name) Open(file.path(out,paste0(name,".json")))
before <- read("sequence")
after <- ReorderStep(before,"approve","earlier")
stopifnot(isTRUE(all.equal(after,read("reordered"),tolerance=0)),
          identical(1/after$edges[[1]]$metadata$zero,-Inf))
pipeline <- Template("pipeline","Evidence pipeline",ThemeParams(mode="ink"))
stopifnot(isTRUE(all.equal(pipeline,read("pipeline"),tolerance=0)))
for (value in list(after,pipeline)) {
 env <- new.env()
 eval(parse(text=Code(value)),env)
 stopifnot(isTRUE(all.equal(env$diagram,value,tolerance=0)))
}
Export(pipeline,file.path(out,"pipeline-r.pptx"))
Export(after,file.path(out,"reordered-r.pptx"))
Export(before,file.path(out,"sequence-r.html"))
cat("Installed R/Python template, reorder, signed zero and code reconstruction agree\n")
