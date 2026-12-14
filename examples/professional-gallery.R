library(DiagramEngine)

gallery <- data.frame(
  name = c("executive-process", "cross-functional-bpmn", "software-architecture", "database-erd",
           "class-uml", "organization", "scientific-relationships", "strategy-map"),
  starter = c("release", "purchase-approval", "cloud", "order-erd", "release-uml",
              "organization", "causal-hypothesis", "strategy-map"),
  accent = c("#235789", "#186761", "#364a89", "#20685d", "#614585", "#375c92", "#3d5e48", "#814b26")
)
args <- commandArgs(TRUE)
reader_only <- "--reader-only" %in% args
args <- args[args != "--reader-only"]
output <- if (length(args)) args[[1]] else "diagramengine-gallery"
dir.create(output, recursive = TRUE, showWarnings = FALSE)
for (i in seq_len(nrow(gallery))) {
  name <- gallery$name[i]
  diagram <- Template(gallery$starter[i], ThemeParams = ThemeParams(accent = gallery$accent[i]), id = name)
  Save(diagram, file.path(output, paste0(name, ".diagram.json")))
  if (!reader_only) Export(diagram, file.path(output, paste0(name, ".html")))
  Export(diagram, file.path(output, paste0(name, "-reader.html")), mode = "reader")
  if (!reader_only) Export(diagram, file.path(output, paste0(name, ".pptx")))
}
