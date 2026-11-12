library(DiagramEngine)
root <- Sys.getenv("DIAGRAMENGINE_EVIDENCE")
d <- Open(file.path(root,"editor.json"))
stopifnot(identical(d$nodes[[1]]$id,7L),identical(d$nodes[[2]]$id,"7"),
          identical(1/d$edges[[1]]$metadata$zero,-Inf),
          identical(d$edges[[1]]$metadata$ulp,1.0000000000000002))
Export(d,file.path(root,"editor-r.html"))
