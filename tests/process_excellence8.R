library(DiagramEngine)
out <- commandArgs(TRUE)[[1]]
before <- Open(file.path(out,"linear.json"))
after <- RemoveStep(before,"1")
expected <- Open(file.path(out,"reconnected.json"))
stopifnot(isTRUE(all.equal(after,expected,tolerance=0)),
          identical(1/after$edges[[1]]$metadata$zero,-Inf),
          after$edges[[1]]$source==1, after$edges[[1]]$target=="publish",
          "RemoveStep" %in% names(Discover()))
before$edges[[2]]$metadata$zero <- 0
bad <- tryCatch(RemoveStep(before,"1"),error=conditionMessage)
stopifnot(is.character(bad),grepl("conflicting connection metadata",bad))
p <- list(Port("in",direction="input",side="left",value_type="Observation"),
          Port("out",direction="output",side="right",value_type="Observation"))
crossed <- InsertStep(Open(file.path(out,"lanes.json")),"delivery",Node("review","Validate delivery",ports=p),"after-review","in","out")
stopifnot(isTRUE(all.equal(crossed,Open(file.path(out,"crossed.json")),tolerance=0)),
          crossed$nodes[[6]]$NodeParams$parent=="system")
for (value in list(after,crossed)) {
 env <- new.env()
 eval(parse(text=Code(value)),env)
 stopifnot(isTRUE(all.equal(env$diagram,value,tolerance=0)))
}
Export(after,file.path(out,"reconnected-r.pptx"))
Export(crossed,file.path(out,"crossed-r.pptx"))
Export(Open(file.path(out,"linear.json")),file.path(out,"linear-r.html"))
cat("Installed R and Python process edits agree exactly; refusals, signed zero and code reconstruction passed\n")
