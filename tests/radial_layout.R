library(DiagramEngine)
ids <- list("root", 1, "1", "leaf-a", "leaf-b")
nodes <- lapply(seq_along(ids), function(i) {
  Node(ids[[i]], as.character(ids[[i]]),
       NodeParams = NodeParams(x = 250 + (i - 1) * 130, y = 270, width = 100, height = 48),
       metadata = list(measurement = list(-0.0, 1.0000000000000002)))
})
edges <- list(Edge("link-0", "root", 1), Edge("link-1", "root", "1"),
              Edge("link-2", 1, "leaf-a"), Edge("link-3", "1", "leaf-b"))
before <- Diagram(nodes, edges, id = "radial-test", LayoutParams = LayoutParams(algorithm = "elk-radial"))
after <- Arrange(before, fixed = list("root"))
stopifnot(isTRUE(all.equal(before$nodes[[1]], after$nodes[[1]], tolerance = 0)),
          isTRUE(all.equal(before$edges, after$edges, tolerance = 0)),
          isTRUE(all.equal(after, Arrange(before, fixed = list("root")), tolerance = 0)))
center <- function(n) with(n$NodeParams, c(x + width / 2, y + height / 2))
radii <- vapply(after$nodes[-1], function(n) sqrt(sum((center(n) - center(after$nodes[[1]]))^2)), 0.0)
stopifnot(abs(radii[1] - radii[2]) < 1e-9, abs(radii[3] - radii[4]) < 1e-9, radii[3] > radii[1])
file <- tempfile(fileext = ".json")
Save(after, file)
restored <- Open(file)
stopifnot(isTRUE(all.equal(restored, after, tolerance = 0)),
          identical(1 / restored$nodes[[1]]$metadata$measurement[[1]], -Inf),
          identical(restored$nodes[[1]]$metadata$measurement[[2]], 1.0000000000000002))
cat("R radial tree geometry, typed identities, determinism and native round trip passed\n")
