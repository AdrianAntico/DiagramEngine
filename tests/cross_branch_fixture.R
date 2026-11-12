library(DiagramEngine)
root <- Sys.getenv("DIAGRAMENGINE_EVIDENCE")
d <- Open(file.path(root,"cross-branch.json"))
keep <- MoveStep(d,1L,"b-target")
moved <- MoveStep(d,1L,"b-target",make_room=TRUE)
stopifnot(isTRUE(all.equal(keep,Open(file.path(root,"cross-branch-keep.json")),tolerance=0)),
          isTRUE(all.equal(moved,Open(file.path(root,"cross-branch-expected.json")),tolerance=0)),
          identical(1/moved$edges[[8]]$metadata$zero,-Inf),
          identical(moved$edges[[8]]$metadata$ulp,1.0000000000000002))
Export(d,file.path(root,"cross-branch-r.html"))
