
library(DiagramEngine)
e <- commandArgs(TRUE)[[1]]
before <- Open(file.path(e,"resize-before.json"))
expected <- Open(file.path(e,"resize-after.json"))
revised <- ResizeNode(before,1,300,90,make_room=TRUE,fixed=list("fixed"))
stopifnot(isTRUE(all.equal(revised,expected,tolerance=0)),1/revised$nodes[[2]]$metadata$zero==-Inf,
          revised$nodes[[3]]$NodeParams$x==380)
stopifnot(inherits(try(ResizeNode(before,1,300,90,make_room=TRUE,fixed=list("1")),silent=TRUE),"try-error"))
Export(before,file.path(e,"resize-r.html"))
cat("Installed R resize matches Python, with pinned refusal and exact data\n")
