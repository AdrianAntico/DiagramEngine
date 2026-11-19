library(DiagramEngine)

args <- commandArgs(trailingOnly = TRUE)
input <- args[[1]]
output <- args[[2]]
dir.create(output, recursive = TRUE)

for (name in c("collector", "trace-model")) {
  original <- Open(file.path(input, paste0(name, ".diagram.json")))
  expected <- Open(file.path(input, paste0(name, ".book.json")))
  book <- ComposePublication(original, PublicationParams(width = 1320, height = 980, minimum_label = 23))
  stopifnot(isTRUE(all.equal(book, expected, tolerance = 0)))
  stopifnot(isTRUE(all.equal(tail(book$pages, 1)[[1]], original, tolerance = 0)))
  technical <- Filter(function(node) node$NodeContentParams$kind != "plain", original$nodes)
  stopifnot(all(vapply(technical, function(node)
    identical(1 / node$metadata$calibration[[1]], -Inf) && node$metadata$calibration[[2]] == 1.0000000000000002, FALSE)))
  Save(book, file.path(output, paste0(name, ".book.json")))
  Export(book, file.path(output, paste0(name, ".html")), mode = "reader")
  cat(name, "R matches Python and preserves typed native appendix and binary64 witnesses\n")
}
