library(DiagramEngine)

nodes <- lapply(list(1L, "1", "prepare", "package", "report", "annotation", "x", "y", "z"),
                function(id) Node(id, as.character(id), metadata=list(zero=-0)))
links <- list(Edge(1L, 1L, "prepare"), Edge("1", "1", "prepare"),
              Edge("also", 1L, "prepare"), Edge("assemble", "prepare", "package"),
              Edge("audit", "package", "report"),
              Edge("guide", "annotation", "package", EdgeParams=EdgeParams(direction="bidirectional")))
doc <- Diagram(nodes, links)
selected <- list("audit", "assemble", "also", "1", 1L)
path <- tempfile(fileext=".json")
Save(doc, path)
before <- readBin(path, "raw", file.info(path)$size)
result <- AnalyzeDependencies(Open(path), selected, "package")
stopifnot(identical(result$scope, "declared-dependencies"),
          identical(result$declared_edges, list(1L, "1", "also", "assemble", "audit")),
          identical(result$required, list(1L, "1", "prepare", "package")),
          identical(result$prerequisite_paths[[1L]], list(node=1L, via="prepare", edge=1L)),
          identical(result$prerequisite_paths[[2L]], list(node="1", via="prepare", edge="1")),
          identical(result$impact_paths, list(list(node="report", via="package", edge="audit"))),
          identical(result$plan, result$required), identical(result$cycles, list()),
          identical(result, AnalyzeDependencies(doc, rev(selected), "package")),
          identical(AnalyzeDependencies(doc, selected, 1L, prerequisite_end="target")$plan,
                    list("report", "package", "prepare", 1L)),
          identical(AnalyzeDependencies(doc, list(), "annotation")$plan, list("annotation")),
          "prerequisite_end" %in% names(Discover("AnalyzeDependencies")$AnalyzeDependencies))

focused <- DependencyView(doc, selected, "package", id="focused-package")
stopifnot(identical(focused$scope$nodes, result$required),
          identical(focused$scope$edges, list(1L, "1", "also", "assemble")),
          isTRUE(all.equal(focused$document$nodes, doc$nodes[1:4], tolerance=0)),
          isTRUE(all.equal(focused$document$edges, doc$edges[1:4], tolerance=0)),
          1 / focused$document$nodes[[1L]]$metadata$zero < 0,
          identical(focused$document$id, "focused-package"))

extra <- list(Edge("retry", "report", "prepare"), Edge("xy", "x", "y"),
              Edge("yx", "y", "x"), Edge("self", "z", "z"))
cyclic <- Diagram(nodes, c(links, extra))
selected <- c(selected, lapply(extra, function(link) link$id))
witness <- list(members=list("prepare", "package", "report"),
                witness=list(nodes=list("prepare", "package", "report", "prepare"),
                             edges=list("assemble", "audit", "retry")))
blocked <- AnalyzeDependencies(cyclic, selected, "package")
stopifnot(is.null(blocked$plan), identical(blocked$cycles, list(witness)),
          identical(AnalyzeDependencies(cyclic, selected, 1L)$plan, list(1L)),
          length(AnalyzeDependencies(cyclic, selected)$cycles) == 3L)
failure <- tryCatch(AnalyzeDependencies(doc, "guide", "package"), error=conditionMessage)
stopifnot(grepl("must be directed", failure, fixed=TRUE))
Save(doc, path)
stopifnot(identical(readBin(path, "raw", file.info(path)$size), before),
          is.infinite(1 / Open(path)$nodes[[1L]]$metadata$zero),
          1 / Open(path)$nodes[[1L]]$metadata$zero < 0)
unlink(path)
cat("Installed R declared dependency paths, plans, cycles and exact persistence passed.\n")
