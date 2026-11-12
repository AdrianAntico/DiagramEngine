library(DiagramEngine)
root <- Sys.getenv("DIAGRAMENGINE_EVIDENCE")
diagram <- Open(file.path(root, "candidate.json"))
stopifnot(identical(diagram$edges[[1]]$source, 1L),
          identical(diagram$edges[[1]]$target, "1"),
          identical(1 / diagram$edges[[1]]$metadata$zero, -Inf),
          identical(diagram$edges[[1]]$metadata$ulp, 1.0000000000000002))
Export(diagram, file.path(root, "candidate-r.html"))
