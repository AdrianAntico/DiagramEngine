library(DiagramEngine)

diagram <- Diagram(
  nodes = list(
    Node(
      id = "platform",
      label = "Research platform",
      NodeParams = NodeParams(x = 0, y = 0, width = 80, height = 120, shape = "group")
    ),
    Node(
      id = "inputs",
      label = "Prepared inputs",
      NodeParams = NodeParams(x = 220, y = 0, width = 80, height = 120, shape = "group", parent = "platform")
    ),
    Node(
      id = "analysis",
      label = "Explicit review",
      NodeParams = NodeParams(x = 440, y = 0, width = 80, height = 120, shape = "group", parent = "platform")
    ),
    Node(
      id = "source",
      label = "Observation store",
      NodeParams = NodeParams(x = 0, y = 150, width = 184, height = 130, parent = "inputs"),
      NodeContentParams = NodeContentParams(kind = "service", details = "Prepared records\nStable supplied IDs", stereotype = "data source"),
      metadata = list("supplied_id" = "source")
    ),
    Node(
      id = "manifest",
      label = "Source manifest",
      NodeParams = NodeParams(x = 220, y = 150, width = 209, height = 115, parent = "inputs"),
      NodeContentParams = NodeContentParams(kind = "service", details = "Literal provenance\nNo inferred confidence"),
      metadata = list("supplied_id" = "manifest")
    ),
    Node(
      id = "api",
      label = "Typed public API",
      NodeParams = NodeParams(x = 440, y = 150, width = 218, height = 150, parent = "analysis"),
      NodeContentParams = NodeContentParams(kind = "service", details = "Inspect / Update / Save\nExplicit execution only", stereotype = "service"),
      metadata = list("supplied_id" = "api")
    ),
    Node(
      id = "review",
      label = "Independent review",
      NodeParams = NodeParams(x = 0, y = 300, width = 234, height = 115, parent = "analysis"),
      NodeContentParams = NodeContentParams(kind = "service", details = "Source-specific contracts\nPreserved evidence"),
      metadata = list("supplied_id" = "review")
    ),
    Node(
      id = "artifact",
      label = "Editable artifact",
      NodeParams = NodeParams(x = 220, y = 300, width = 251, height = 135, parent = "analysis"),
      NodeContentParams = NodeContentParams(kind = "service", details = "Native JSON / readable code\nSVG / editable PowerPoint"),
      metadata = list("supplied_id" = "artifact")
    ),
    Node(
      id = "reader",
      label = "Report reader",
      NodeParams = NodeParams(x = 440, y = 300, width = 192, height = 115),
      NodeContentParams = NodeContentParams(kind = "service", details = "Pan / zoom / inspect\nNo visual mutation"),
      metadata = list("supplied_id" = "reader")
    )
  ),
  edges = list(
    Edge(
      id = "read",
      source = "source",
      target = "api",
      label = "supplied observations",
      EdgeParams = EdgeParams(routing = "orthogonal")
    ),
    Edge(
      id = "provenance",
      source = "manifest",
      target = "review",
      label = "declared provenance",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(dash = "dashed")
    ),
    Edge(
      id = "verify",
      source = "api",
      target = "review",
      label = "review",
      EdgeParams = EdgeParams(routing = "orthogonal")
    ),
    Edge(
      id = "publish",
      source = "review",
      target = "artifact",
      label = "approved artifact",
      EdgeParams = EdgeParams(routing = "orthogonal")
    ),
    Edge(
      id = "embed",
      source = "artifact",
      target = "reader",
      label = "public embedding",
      EdgeParams = EdgeParams(routing = "orthogonal")
    )
  ),
  id = "architecture-60",
  title = "Explicit technical architecture",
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
Save(diagram,file.path(output,"architecture.json"))
Export(diagram,file.path(output,"architecture.html"),mode="reader")
Export(diagram,file.path(output,"architecture-author.html"))
Export(diagram,file.path(output,"architecture.pptx"))
Export(diagram,file.path(output,"architecture.drawio"))
Export(diagram,file.path(output,"architecture.mmd"))
Export(diagram,file.path(output,"architecture.dot"))
