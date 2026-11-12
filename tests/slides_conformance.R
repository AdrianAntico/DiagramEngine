.libPaths(c(Sys.getenv("DIAGRAMENGINE_R_LIBRARY", unset=""), .libPaths()))
library(DiagramEngine)
args <- commandArgs(trailingOnly=TRUE)
if(length(args)!=4L)stop("usage: slides_conformance.R component.pptx-target index frame.json")
component <- args[[1]]
target <- args[[2]]
index <- as.numeric(args[[3]])
frame <- jsonlite::fromJSON(args[[4]], simplifyVector=FALSE)
manifest <- AddToSlide(Open(component), SlideTargetParams(target, index), do.call(PptxFrameParams, lapply(frame, function(value) if(is.character(value)&&grepl("^[0-9]+$",value))as.numeric(value) else value)))
inventory <- lapply(manifest$objects, function(object) list(name=object$name, kind=object$kind, editability=object$editability))
cat(jsonlite::toJSON(list(executor=manifest$executor, python=manifest$python, python_pptx=manifest$python_pptx, editability=manifest$editability, objects=inventory), auto_unbox=TRUE, null="null"))
