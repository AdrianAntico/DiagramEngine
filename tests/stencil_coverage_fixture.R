library(DiagramEngine)
root <- Sys.getenv("DIAGRAMENGINE_EVIDENCE")
for (name in c("process-stencils", "software-stencils", "bpmn-stencils")) {
  source <- Open(file.path(root, paste0(name, ".json")))
  scope <- new.env()
  sys.source(file.path(root, paste0(name, "-code.R")), envir=scope)
  stopifnot(isTRUE(all.equal(source,scope$diagram,tolerance=0,check.attributes=FALSE)))
  if (identical(name,"software-stencils")) {
    stopifnot(identical(source$nodes[[2L]]$id,7L), identical(source$nodes[[3L]]$id,"7"),
              1/source$nodes[[2L]]$metadata$signed==-Inf,
              source$nodes[[2L]]$metadata$ulp==1.0000000000000002)
  }
  Save(scope$diagram, file.path(root, paste0(name, "-r.json")))
  Export(scope$diagram, file.path(root, paste0(name, "-r.html")))
  Export(scope$diagram, file.path(root, paste0(name, "-r.pptx")))
}
cat("All three R-generated programs reconstructed exactly and exported to PowerPoint and HTML\n")
