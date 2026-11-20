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

visual_label <- Update(base, 1L, label="Reviewed label", metadata=list(value=-0.0))
source_label <- Update(base, 1L, label="Incoming label", metadata=list(value=0.5))
source_label <- Update(source_label, "1", label="Unrelated incoming text")
label_receipt <- ReconcileRevisions(base, visual_label, source_label)$conflict
choice <- list(list(conflict=label_receipt, choice="visual"))
precision_receipt <- ReconcileRevisions(base, visual_label, source_label, decisions=choice)$conflict
choice[[2L]] <- list(conflict=precision_receipt, choice="visual")
accepted_choices <- ReconcileRevisions(base, visual_label, source_label, decisions=choice)
stopifnot(accepted_choices$status == "ready",
          accepted_choices$document$nodes[[1L]]$label == "Reviewed label",
          identical(1 / accepted_choices$document$nodes[[1L]]$metadata$value, -Inf),
          accepted_choices$document$nodes[[2L]]$label == "Unrelated incoming text",
          identical(label_receipt$diagram_id, "review"))
newer <- Update(source_label, 1L, label="Later label")
stopifnot(ReconcileRevisions(base, visual_label, newer, decisions=choice)$status == "conflict")

shape_base <- Update(base, edges=list(Edge("handoff", 1L, "1")))
polygon <- Update(shape_base, 1L, label="Canvas polygon", metadata=list(value=-0.0),
                  NodeParams=NodeParams(x=50, y=30, shape="polygon",
                                        vertices=list(c(0,0),c(1,0),c(0.5,1))))
route <- "M 0 .2 L 1 0 L .8 1 Z"
source <- Update(shape_base, 1L, NodeParams=NodeParams(x=20, y=55, shape="path", path=route))
source <- Update(source, "1", label="Source checksum")
shape_receipt <- ReconcileRevisions(shape_base, polygon, source)$conflict
stopifnot(shape_receipt$operation$field == "shape", identical(shape_receipt$operation$id, 1L))
for (choice in c("source", "visual")) {
  result <- ReconcileRevisions(shape_base, polygon, source,
                               decisions=list(list(conflict=shape_receipt, choice=choice)))
  node <- result$document$nodes[[1L]]
  geometry <- node$NodeParams
  stopifnot(result$status == "ready", node$label == "Canvas polygon",
            identical(1 / node$metadata$value, -Inf), geometry$x == 50, geometry$y == 55,
            result$document$nodes[[2L]]$label == "Source checksum",
            length(CompareRevisions(result$document, Open(result$document))) == 0L)
  if (choice == "source") {
    stopifnot(geometry$shape == "path", geometry$path == route, length(geometry$vertices) == 0L)
  } else {
    stopifnot(geometry$shape == "polygon", geometry$path == "", length(geometry$vertices) == 3L)
  }
}

layers <- Diagram(id="layers", nodes=list(Node(1L), Node("1"), Node("third"), Node("fourth")))
reviewed <- layers
reviewed$nodes <- layers$nodes[c(2,1,3,4)]
incoming <- layers
incoming$nodes <- layers$nodes[c(1,2,4,3)]
merged <- ReconcileRevisions(layers, reviewed, incoming)
stopifnot(merged$status == "ready",
          identical(lapply(merged$document$nodes, function(node) node$id), list("1", 1L, "fourth", "third")))

reviewed <- layers
reviewed$nodes <- layers$nodes[c(2,1,3,4)]
incoming <- Update(layers, remove_nodes=list("fourth"), nodes=list(Node("new")))
reordered <- ReconcileRevisions(layers, reviewed, incoming)
stopifnot(reordered$status == "ready",
          identical(lapply(reordered$document$nodes, function(node) node$id), list("1", 1L, "third", "new")))
split <- incoming
split$nodes <- incoming$nodes[c(1,4,2,3)]
stopifnot(ReconcileRevisions(layers, reviewed, split)$status == "conflict")

source <- Update(base, metadata=list(commit="first", retired=NULL),
                 edges=list(Edge("handoff", 1L, "1", metadata=list(revision="first"))))
canvas <- Update(source, metadata=list(commit="first", reviewed=NULL))
canvas <- Update(canvas, "handoff", kind="edge",
                 metadata=list(revision="first", offset=-0.0, precision=1.0000000000000002))
incoming <- Update(source, metadata=list(commit="second", retired=NULL, available=TRUE))
incoming <- Update(incoming, "handoff", kind="edge", metadata=list(revision="second"))
result <- ReconcileRevisions(source, canvas, incoming)
record <- result$document
stopifnot(result$status == "ready", record$metadata$commit == "second", record$metadata$available,
          "reviewed" %in% names(record$metadata), is.null(record$metadata$reviewed),
          !"retired" %in% names(record$metadata), record$edges[[1L]]$metadata$revision == "second",
          identical(record$edges[[1L]]$source, 1L), identical(record$edges[[1L]]$target, "1"),
          identical(1 / record$edges[[1L]]$metadata$offset, -Inf),
          identical(record$edges[[1L]]$metadata$precision, 1.0000000000000002))
refused <- ReconcileRevisions(source, canvas, Update(incoming, metadata=list(commit="third", retired=1L)))
stopifnot(refused$status == "conflict", is.null(refused$document),
          grepl('metadata key "retired"', refused$conflict$message, fixed=TRUE))

paths <- commandArgs(trailingOnly=TRUE)
if (length(paths) == 2L && paths[[2L]] == "--source-annotations") {
  at <- function(step, name) file.path(paths[[1L]], sprintf("refresh-%d-%s.diagram.json", step, name))
  for (step in 1:2) {
    proposal <- ReconcileRevisions(at(step, "base"), at(step, "reviewed"), at(step, "incoming"))
    expected <- Open(at(step, "accepted"))
    stopifnot(proposal$status == "ready", length(CompareRevisions(proposal$document, expected)) == 0L,
              length(proposal$document$edges) == c(85L,117L)[step])
    values <- Inspect(proposal$document, "module:js:kernel.js")$metadata$verified_values
    stopifnot(identical(1 / values$zero, -Inf), identical(values$sample, 1.0000000000000002),
              identical(values$references, list(1L, "1")))
    rebuilt <- new.env(parent=globalenv())
    eval(parse(text=Code(proposal$document, "r")), rebuilt)
    stopifnot(length(CompareRevisions(proposal$document, rebuilt$diagram)) == 0L)
  }
} else if (length(paths)) {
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
