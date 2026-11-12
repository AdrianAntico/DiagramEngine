library(DiagramEngine)
out <- commandArgs(TRUE)[[1]]
before <- Open(file.path(out,"regional-before.json"))
after <- Arrange(before,ids=c("a","b","c"))
expected <- Open(file.path(out,"regional-after.json"))
stopifnot(isTRUE(all.equal(after,expected,tolerance=0)),1/after$edges[[2]]$metadata$zero==-Inf,
          after$edges[[1]]$EdgeParams$label_offset_x==12.5)
Export(before,file.path(out,"regional-before-r.html"))
cat("Regional layout: exact R/Python result, signed zero and authored offset\n")
