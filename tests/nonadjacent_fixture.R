library(DiagramEngine)
root <- Sys.getenv("DIAGRAMENGINE_EVIDENCE")
d <- Open(file.path(root,"nonadjacent.json"))
moved <- MoveStep(d,1L,"d")
stopifnot(isTRUE(all.equal(moved,Open(file.path(root,"nonadjacent-expected.json")),tolerance=0)),
          identical(1/moved$edges[[6]]$metadata$zero,-Inf),
          identical(moved$edges[[6]]$metadata$ulp,1.0000000000000002))
Export(d,file.path(root,"nonadjacent-r.html"))
