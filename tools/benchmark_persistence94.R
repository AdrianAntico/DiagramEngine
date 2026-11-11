# Repeat public native persistence and HTML export on one installed build.
args <- commandArgs(TRUE)
.libPaths(c(args[[1]],.libPaths()))
library(DiagramEngine)
source <- args[[2]]
output <- args[[3]]
dir.create(output,recursive=TRUE,showWarnings=FALSE)
trial <- function() {
 path <- file.path(output,"saved.json")
 html <- file.path(output,"export.html")
 seconds <- list()
 measure <- function(name,expr) {
  start <- proc.time()[["elapsed"]]
  result <- force(expr)
  seconds[[name]] <<- proc.time()[["elapsed"]]-start
  result
 }
 native <- measure("open",Open(source))
 measure("save",Save(native,path))
 reopened <- measure("reopen",Open(path))
 stopifnot(identical(native,reopened,num.eq=FALSE,attrib.as.set=FALSE))
 zero <- writeBin(-0.0,raw(),size=8)
 ulp <- writeBin(1.0000000000000002,raw(),size=8)
 stopifnot(all(vapply(reopened$nodes,function(node)
  identical(writeBin(node$metadata$zero,raw(),size=8),zero)&&
  identical(writeBin(node$metadata$ulp,raw(),size=8),ulp),logical(1))))
 first <- native$nodes[[1L]]
 geometry <- first$NodeParams
 geometry$width <- geometry$width+1
 updated <- measure("target",Update(native,target=first$id,NodeParams=do.call(NodeParams,geometry)))
 first$NodeParams <- geometry
 stopifnot(isTRUE(all.equal(updated$nodes[[1L]],first,tolerance=0)),
           identical(updated$nodes[[1L]]$metadata,first$metadata,num.eq=FALSE),
           identical(updated$nodes[-1L],native$nodes[-1L],num.eq=FALSE),
           identical(updated$edges,native$edges,num.eq=FALSE))
 measure("export",Export(native,html))
 list(seconds=seconds,nativeBytes=file.info(path)$size,htmlBytes=file.info(html)$size,exactCompanions=TRUE)
}
rows <- replicate(as.integer(args[[4]]),trial(),simplify=FALSE)
medians <- lapply(names(rows[[1L]]$seconds),function(k)median(vapply(rows,function(row)row$seconds[[k]],numeric(1))))
names(medians) <- names(rows[[1L]]$seconds)
jsonlite::write_json(list(rows=rows,medians=medians),file.path(output,"RESULT.json"),auto_unbox=TRUE,pretty=TRUE)
print(medians)
