library(DiagramEngine)
out <- commandArgs(trailingOnly = TRUE)[[1]]
diagram <- Open(file.path(out, "diagram.json"))
writeLines(as.character(Render(diagram)), file.path(out, "r.html"), useBytes = TRUE)
