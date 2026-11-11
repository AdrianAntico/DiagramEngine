library(DiagramEngine)
e <- commandArgs(TRUE)[[1]]
before <- Open(file.path(e,"section-before.json"))
after <- MoveSection(before,list("account","equipment"),"manager")
stopifnot(isTRUE(all.equal(after,Open(file.path(e,"section-after.json")),tolerance=0)),
          identical(1/after$nodes[[5]]$metadata$zero,-Inf))
cat("Installed R section matches Python exactly\n")
