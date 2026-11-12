library(DiagramEngine)
root <- Sys.getenv("DIAGRAMENGINE_EVIDENCE")
source <- Open(file.path(root, "candidate-source.json"))
for (algorithm in c("grid", "dagre", "elk-layered")) {
  result <- Arrange(source, ids=c("anchor", "section"), fixed="anchor",
                    LayoutParams=LayoutParams(algorithm=algorithm, columns=2L))
  expected <- Open(file.path(root, paste0("candidate-", algorithm, ".json")))
  before <- source$nodes[[3L]]$NodeParams
  after <- result$nodes[[3L]]$NodeParams
  dx <- after$x-before$x
  dy <- after$y-before$y
  pins <- lapply(source$edges[[1L]]$EdgeParams$waypoints, function(pin) {
    list(pin[[1L]]+dx, pin[[2L]]+dy)
  })
  stopifnot(isTRUE(all.equal(result, expected, tolerance=0)),
            isTRUE(all.equal(result$edges[[1L]]$EdgeParams$waypoints, pins, tolerance=0)),
            1/result$edges[[1L]]$metadata$signed==-Inf,
            result$edges[[1L]]$metadata$ulp==1.0000000000000002)
}
fractional <- Open(file.path(root, "candidate-fractional-source.json"))
result <- Arrange(fractional, ids=c("anchor", "section"), fixed="anchor")
expected <- Open(file.path(root, "candidate-fractional-expected.json"))
stopifnot(isTRUE(all.equal(result, expected, tolerance=0)),
          1/result$edges[[1L]]$metadata$signed==-Inf)
Export(source, file.path(root, "candidate-source-r.html"))
cat("Compound layout: three installed R/Python results, exact pins and binary64 values\n")
