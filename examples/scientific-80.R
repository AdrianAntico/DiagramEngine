library(DiagramEngine)

diagram <- Diagram(
  nodes = list(
    Node(
      id = "schema",
      label = "Supplied observation schema",
      NodeParams = NodeParams(x = 0, y = 0, width = 80, height = 120, shape = "group")
    ),
    Node(
      id = 1,
      label = "Observation",
      NodeParams = NodeParams(x = 220, y = 0, width = 234, height = 170, shape = "rectangle", parent = "schema"),
      NodeContentParams = NodeContentParams(kind = "erd-entity", details = "PK observation_id: string\nFK sample_id: string", footer = "value: supplied binary64"),
      metadata = list("supplied_id" = "1", "quantity" = "12345678901234567890.123456789", "ulp" = 1.0000000000000002, "tiny" = 2e-16, "negative_zero" = "-0")
    ),
    Node(
      id = "1",
      label = "Sample",
      NodeParams = NodeParams(x = 440, y = 0, width = 209, height = 151, shape = "rectangle", parent = "schema"),
      NodeContentParams = NodeContentParams(kind = "erd-entity", details = "PK sample_id: string\nlabel: supplied text", footer = "No inferred population"),
      metadata = list("supplied_id" = "1")
    ),
    Node(
      id = "method",
      label = "Method",
      NodeParams = NodeParams(x = 0, y = 150, width = 226, height = 151, shape = "rectangle", parent = "schema"),
      NodeContentParams = NodeContentParams(kind = "erd-entity", details = "PK method_id: string\nversion: supplied string", footer = "No estimator executed"),
      metadata = list("supplied_id" = "method")
    ),
    Node(
      id = "result",
      label = "Result",
      NodeParams = NodeParams(x = 220, y = 150, width = 280, height = 151, shape = "rectangle", parent = "schema"),
      NodeContentParams = NodeContentParams(kind = "erd-entity", details = "PK result_id: string\nFK observation_id: string", footer = "quantity: supplied decimal string"),
      metadata = list("supplied_id" = "result")
    ),
    Node(
      id = "provenance",
      label = "Provenance",
      NodeParams = NodeParams(x = 440, y = 150, width = 226, height = 151),
      NodeContentParams = NodeContentParams(kind = "service", details = "Exact typed identities\nFinite supplied metadata", footer = "No confidence claim"),
      metadata = list("supplied_id" = "provenance")
    )
  ),
  edges = list(
    Edge(
      id = "sample-ref",
      source = 1,
      target = "1",
      label = "supplied FK sample_id",
      EdgeParams = EdgeParams(routing = "orthogonal")
    ),
    Edge(
      id = "method-ref",
      source = 1,
      target = "method",
      label = "supplied method_id",
      EdgeParams = EdgeParams(routing = "orthogonal")
    ),
    Edge(
      id = "result-ref",
      source = "result",
      target = 1,
      label = "supplied observation_id",
      EdgeParams = EdgeParams(routing = "orthogonal")
    ),
    Edge(
      id = "audit",
      source = "result",
      target = "provenance",
      label = "source-specific evidence",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(dash = "dashed")
    )
  ),
  id = "scientific-60",
  title = "Prepared scientific observation schema",
  ThemeParams = ThemeParams(mode = "ink"),
  LayoutParams = LayoutParams(algorithm = "elk-layered", gap = 48, rank_gap = 100),
  EditorParams = EditorParams(inspector = FALSE, height = 900),
  metadata = list("scope" = "Illustrative supplied technical structure, not analytical findings or executable workflow", "precision" = "Exact supplied values and identities; no inferred relationships")
)

args <- commandArgs(TRUE)
output <- if(length(args))args[[1]] else "."
dir.create(output,recursive=TRUE,showWarnings=FALSE)
diagram <- Arrange(diagram)
print(Inspect(diagram)$nodes)
Save(diagram,file.path(output,"scientific.json"))
Export(diagram,file.path(output,"scientific.html"),mode="reader")
Export(diagram,file.path(output,"scientific-author.html"))
Export(diagram,file.path(output,"scientific.pptx"))
Export(diagram,file.path(output,"scientific.drawio"))
Export(diagram,file.path(output,"scientific.mmd"))
Export(diagram,file.path(output,"scientific.dot"))
