args <- commandArgs(TRUE)
.libPaths(c(args[[1]], .libPaths()))
library(DiagramEngine)
dir.create(args[[3]], recursive=TRUE, showWarnings=FALSE)
output <- file.path(args[[3]], "saved.json")
started <- proc.time()[["elapsed"]]
document <- Open(args[[2]])
open <- proc.time()[["elapsed"]] - started
started <- proc.time()[["elapsed"]]
Save(document, output)
save <- proc.time()[["elapsed"]] - started
started <- proc.time()[["elapsed"]]
back <- Open(output)
reopen <- proc.time()[["elapsed"]] - started
stopifnot(identical(document, back, num.eq=FALSE, attrib.as.set=FALSE))
zero <- writeBin(-0.0, raw(), size=8)
ulp <- writeBin(1.0000000000000002, raw(), size=8)
stopifnot(all(vapply(back$nodes, function(n)
  identical(writeBin(n$metadata$zero, raw(), size=8), zero) &&
  identical(writeBin(n$metadata$ulp, raw(), size=8), ulp), logical(1))))
result <- list(installed=find.package("DiagramEngine"), nodes=length(document$nodes),
  edges=length(document$edges), openSeconds=open, saveSeconds=save,
  reopenSeconds=reopen, outputBytes=file.info(output)$size, exactValuesAndStructure=TRUE)
jsonlite::write_json(result, file.path(args[[3]], "RESULT.json"), auto_unbox=TRUE, pretty=TRUE)
cat(jsonlite::toJSON(result, auto_unbox=TRUE), "\n")
