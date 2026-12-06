library(DiagramEngine)

original <- Diagram(nodes=list(Node("a", "First"), Node("b", "Second")),
                    edges=list(Edge("edge", "a", "b")), id="editor-test")
editor <- EditorParams(height=560L, toolbar=FALSE)
revised <- Update(original, EditorParams=editor)
full <- Update(original, title=original$title, EditorParams=editor)
stopifnot(identical(revised, full), identical(Open(revised), full),
          identical(original$nodes, revised$nodes), identical(original$edges, revised$edges),
          !identical(original$EditorParams, revised$EditorParams))
broken <- original
broken$edges[[1]]$source <- "missing"
stopifnot(inherits(try(Update(broken, EditorParams=editor), silent=TRUE), "try-error"),
          inherits(try(Update(original, EditorParams=EditorParams(height=-1)), silent=TRUE), "try-error"))
