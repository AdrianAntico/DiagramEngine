
library(DiagramEngine)
e <- commandArgs(TRUE)[[1]]
before <- Open(file.path(e,"compact-before.json"))
after <- RemoveStep(before,"inspect",compact=TRUE)
expected <- Open(file.path(e,"compact-after.json"))
stopifnot(isTRUE(all.equal(after,expected,tolerance=0)),1/tail(after$edges,1)[[1]]$metadata$zero==-Inf)
Export(before,file.path(e,"compact-r.html"))
cat("Installed R compaction matches Python exactly\n")
