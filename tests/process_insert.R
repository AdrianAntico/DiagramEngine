library(DiagramEngine)
out <- commandArgs(TRUE)[[1]]
source <- Node(1, "Feed", NodeParams(x=40, y=80),
               ports=list(Port("output", direction="output", value_type="MW", max_connections=1)))
target <- Node("1", "Publish", NodeParams(x=690, y=80),
               ports=list(Port("input", direction="input", value_type="MW", max_connections=1)))
edge <- Edge(2, 1, "1", "Review gate",
             EdgeParams(source_port="output", target_port="input", routing="orthogonal", label_offset_y=-12),
             metadata=list(negative_zero=-0, ulp=1.0000000000000002))
original <- Diagram(list(source,target),list(edge))
step <- Node("review", "Verify observations",
             ports=list(Port("in", direction="input", value_type="MW"), Port("out", direction="output", value_type="MW")))
after <- InsertStep(original, 2, step, "2", "in", "out")
stopifnot(length(original$nodes)==2L, length(after$nodes)==3L, is.null(step$NodeParams$x),
          isTRUE(all.equal(original$nodes,after$nodes[1:2],tolerance=0)),
          after$edges[[1]]$id==2, after$edges[[2]]$id=="2",
          after$edges[[1]]$target=="review", after$edges[[2]]$source=="review",
          after$edges[[1]]$label=="Review gate", after$edges[[2]]$label=="",
          after$edges[[1]]$metadata$ulp==1.0000000000000002,
          identical(1/after$edges[[1]]$metadata$negative_zero,-Inf),
          is.list(Discover("InsertStep")))
bad <- tryCatch(InsertStep(original,2,step,"2",NULL,"out"),error=conditionMessage)
stopifnot(is.character(bad), grepl("input port",bad))
file <- file.path(out,"insert-r.json")
Save(after,file)
reopened <- Open(file)
stopifnot(isTRUE(all.equal(after,reopened,tolerance=0)), identical(1/reopened$edges[[1]]$metadata$negative_zero,-Inf))
code <- new.env()
eval(parse(text=Code(reopened)),code)
stopifnot(any(vapply(as.list(code), function(value) isTRUE(all.equal(value,reopened,tolerance=0)), logical(1))))
Export(reopened,file.path(out,"insert-r.pptx"))
cat("Installed R insertion, typed endpoints, exact reopen and reconstruction passed\n")
