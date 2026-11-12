
library(DiagramEngine)
root <- Sys.getenv("DIAGRAMENGINE_EVIDENCE")
d <- Open(file.path(root,"section.json"))
after <- MoveSection(d,list("subset"),parent="destination",x=40,y=68)
stopifnot(isTRUE(all.equal(after,Open(file.path(root,"candidate-after.json")),tolerance=0)),
          identical(1/after$edges[[1]]$metadata$zero,-Inf),
          identical(after$edges[[1]]$metadata$ulp,1.0000000000000002),
          identical(after$edges[[1]]$source,1L),
          identical(after$edges[[1]]$target,"1"),
          isTRUE(all.equal(after$edges[[2]],d$edges[[2]],tolerance=0)),
          isTRUE(all.equal(MoveSection(after,list("subset"),parent="origin",x=35,y=62),d,tolerance=0)))
Save(after,file.path(root,"candidate-r-after.json"))
Export(d,file.path(root,"candidate-r-author.html"))
cat("Installed R and Python agree on nested section route geometry and exact data\n")
