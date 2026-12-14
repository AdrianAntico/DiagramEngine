library(DiagramEngine)
refusal <- function(expr, pattern) {
  message <- tryCatch({force(expr); ""}, error = conditionMessage)
  stopifnot(grepl(pattern, message))
}
refusal(Diagram(list(Node("review"), Node("review"))), "Duplicate node identity.*review.*unique")
refusal(Diagram(list(Node("review")), list(Edge("e","review","missing"))), "missing.*existing id")
refusal(Export(Diagram(), tempfile(fileext=".html"), format=""), "extension")
