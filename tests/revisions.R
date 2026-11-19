library(DiagramEngine)

base <- Diagram(id="review", nodes=list(
  Node(1L, "Numeric", NodeParams(x=20,y=30), metadata=list(value=0.0)),
  Node("1", "Text")
))
reviewed <- Update(base, 1L, NodeParams=NodeParams(x=50,y=30),
                   metadata=list(value=-0.0, sample=1.0000000000000002))
incoming <- Update(base, "1", label="Source edit")
incoming <- Update(incoming, edges=list(Edge("record", 1L, "1")))
accepted <- ReconcileRevisions(base, reviewed, incoming)
new <- accepted$document
stopifnot(accepted$status == "ready", is.null(accepted$conflict),
          identical(new$nodes[[1L]]$id, 1L), identical(new$nodes[[2L]]$id, "1"),
          new$nodes[[1L]]$NodeParams$x == 50, new$nodes[[2L]]$label == "Source edit",
          identical(1 / new$nodes[[1L]]$metadata$value, -Inf),
          identical(new$nodes[[1L]]$metadata$sample, 1.0000000000000002),
          isTRUE(all.equal(new$edges, incoming$edges, tolerance=0)), length(CompareRevisions(incoming,new)) == 2L,
          length(ReconcileRevisions(base, reviewed, new)$changes) == 0L)

changed <- Update(incoming, 1L, NodeParams=NodeParams(x=55,y=30))
refused <- ReconcileRevisions(base, reviewed, changed)
stopifnot(refused$status == "conflict", is.null(refused$document),
          identical(refused$conflict$operation$path, list("NodeParams", "x")),
          refused$conflict$incoming == 55, base$nodes[[1L]]$NodeParams$x == 20,
          all(c("CompareRevisions","ReconcileRevisions") %in% names(Discover())))

paths <- commandArgs(trailingOnly=TRUE)
if (length(paths)) {
  stopifnot(length(paths) == 1L)
  at <- function(name) file.path(paths[[1L]], paste0(name,".diagram.json"))
  production <- ReconcileRevisions(at("base"),at("reviewed"),at("incoming"))
  expected <- Open(at("reconciled"))
  stopifnot(production$status == "ready", length(production$document$edges) == 85L,
            length(CompareRevisions(production$document, expected)) == 0L)
  rebuilt <- new.env(parent=globalenv())
  eval(parse(text=Code(production$document,"r")), rebuilt)
  stopifnot(length(CompareRevisions(production$document,rebuilt$diagram)) == 0L)
  values <- Inspect(production$document,"dir:js")$metadata$witness_values
  stopifnot(identical(1/values$zero,-Inf), identical(values$sample,1.0000000000000002),
            identical(values$references,list(1L,"1")))
  document <- Open(at("base"))
  dependency_ids <- lapply(document$edges,function(edge) edge$id)
  plan <- AnalyzeDependencies(document, dependency_ids, prerequisite_end="target")
  stopifnot(length(plan$plan) == 38L, length(plan$cycles) == 0L)
}
cat("Native revision review and reconstruction passed\n")
