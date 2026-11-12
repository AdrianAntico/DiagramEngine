library(DiagramEngine)

phases <- list(
  Intake = c("Receive release request", "Confirm owner", "Record scope", "Check prerequisites", "Schedule review"),
  `Technical review` = c("Review changes", "Run integration tests", "Check dependencies", "Validate rollback", "Record technical sign-off"),
  `Business approval` = c("Review release notes", "Check customer impact", "Confirm support plan", "Approve go-live window", "Authorize release"),
  Publication = c("Tag approved version", "Publish artifacts", "Notify support", "Monitor first use", "Close release record")
)
nodes <- edges <- list()
for (phase in seq_along(phases)) {
  row <- phase - 1L
  parent <- paste0("phase-", phase)
  nodes[[length(nodes) + 1L]] <- Node(parent, names(phases)[phase],
    NodeParams = NodeParams(shape = "group", x = 24, y = 24 + 155 * row, width = 1090, height = 125),
    NodeStyleParams = NodeStyleParams(fill = "#f6f9ff", border_color = "#a7b9d6", shadow = FALSE))
  for (offset in 0:4) {
    index <- row * 5L + offset + 1L
    column <- if (row %% 2L) 4L - offset else offset
    source <- if (offset == 4L) "bottom" else if (row %% 2L) "left" else "right"
    target <- if (offset == 0L) "top" else if (row %% 2L) "right" else "left"
    nodes[[length(nodes) + 1L]] <- Node(paste0("step-", index), phases[[phase]][offset + 1L],
      NodeParams = NodeParams(parent = parent, shape = if (index %in% c(1, 20)) "terminator" else "roundrect",
        x = 51 + 210 * column, y = 45, width = 185, height = 56),
      NodeStyleParams = NodeStyleParams(font_size = 15, font_weight = 600, shadow = FALSE),
      ports = list(Port("input", side = target, direction = "input"), Port("output", side = source, direction = "output")))
    if (index > 1L) {
      edges[[length(edges) + 1L]] <- Edge(paste0("flow-", index - 1L), paste0("step-", index - 1L), paste0("step-", index),
        EdgeParams = EdgeParams(routing = "straight", source_port = "output", target_port = "input"))
    }
  }
}
diagram <- Diagram(nodes, edges, title = "Release approval from request to publication", id = "release-approval",
                   ThemeParams = ThemeParams(accent = "#27528a", background = "#ffffff"))
args <- commandArgs(TRUE)
output <- if (length(args)) args[[1]] else "release-approval.html"
Export(diagram, output)
Export(diagram, paste0(tools::file_path_sans_ext(output), ".pptx"))
