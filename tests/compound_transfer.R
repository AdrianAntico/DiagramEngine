library(DiagramEngine)
root <- Sys.getenv("DIAGRAMENGINE_EVIDENCE")
source <- Open(file.path(root,"transfer.json"))
after <- MoveStep(source,1,"review",make_room=TRUE,compact_origin=TRUE)
stopifnot(isTRUE(all.equal(after,Open(file.path(root,"candidate-after.json")),tolerance=0)),
          identical(1/after$edges[[6]]$metadata$zero,-Inf),
          identical(after$edges[[6]]$metadata$ulp,1.0000000000000002),
          isTRUE(all.equal(after$edges[[6]],source$edges[[6]],tolerance=0)))
Save(after,file.path(root,"candidate-r-after.json"))
Export(source,file.path(root,"candidate-r-author.html"))
cat("Installed R and Python agree on compound lane geometry and exact data\n")
