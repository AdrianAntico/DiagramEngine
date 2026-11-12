library(DiagramEngine)
root <- Sys.getenv("DIAGRAMENGINE_EVIDENCE")
for(variant in c("clear","blocked")){
  native <- Open(file.path(root,paste0("candidate-",variant,".json")))
  stopifnot(identical(native$nodes[[3]]$id,1L),identical(native$nodes[[4]]$id,"1"),
            identical(1/native$nodes[[3]]$metadata$zero,-Inf),
            identical(native$edges[[1]]$metadata$ulp,1.0000000000000002))
  Export(native,file.path(root,paste0("candidate-r-",variant,".html")))
}
