.libPaths(c(Sys.getenv("DIAGRAMENGINE_R_LIBRARY"), .libPaths()))
library(DiagramEngine)
folder <- commandArgs(trailingOnly=TRUE)[[1]]
dir.create(folder, recursive=TRUE, showWarnings=FALSE)
d <- Diagram(list(
  Node("source", "Prepared source", NodeParams=NodeParams(x=20, y=20), ports=list(
    Port("out", direction="output", value_type="Observation", label="readings"))),
  Node("check", "Validate", NodeParams=NodeParams(x=20, y=150), ports=list(
    Port("in", side="left", direction="input", value_type="Observation", label="sample"),
    Port("out", direction="output", value_type="Validated", label="result"),
    Port("note", direction="both", label="note"))),
  Node("report", "Report", NodeParams=NodeParams(x=20, y=280), ports=list(
    Port("in", side="left", direction="input", label="finding")))
), list(
  Edge("e1", "source", "check", EdgeParams=EdgeParams(source_port="out", target_port="in", routing="orthogonal")),
  Edge("e2", "check", "report", EdgeParams=EdgeParams(source_port="out", target_port="in", routing="orthogonal"))
), id="a11y-ports", title="Port accessibility")
Export(d, file.path(folder, "a11y-r.html"))
