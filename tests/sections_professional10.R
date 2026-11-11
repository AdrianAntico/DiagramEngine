library(DiagramEngine)
out <- commandArgs(TRUE)[[1]]
read <- function(name) Open(file.path(out,paste0(name,".json")))
source <- read("section-source")
destination <- read("section-destination")
section <- CopySection(source,list("collection"))
stopifnot(isTRUE(all.equal(section,read("section"),tolerance=0)),
          identical(1/section$nodes[[2]]$metadata$zero,-Inf))
result <- PasteSection(destination,section,x=1200,y=350)
n <- length(destination$nodes)
e <- length(destination$edges)
stopifnot(isTRUE(all.equal(result$nodes[seq_len(n)],destination$nodes,tolerance=0)),
          length(result$nodes)==n+3L, length(result$edges)==e+1L,
          result$nodes[[n+1L]]$NodeParams$x==1200,
          result$nodes[[n+1L]]$NodeParams$y==350,
          result$nodes[[n+2L]]$NodeParams$parent==result$nodes[[n+1L]]$id,
          result$edges[[e+1L]]$source==result$nodes[[n+2L]]$id,
          identical(1/result$nodes[[n+2L]]$metadata$zero,-Inf))
cat("Installed R section matches Python and preserves pasted native records\n")
