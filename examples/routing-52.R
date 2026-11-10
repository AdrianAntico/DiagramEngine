library(DiagramEngine)

diagram <- Diagram(
  nodes = list(
    Node(id = 1, label = "Prepared input", NodeParams = NodeParams(x = 40, y = 160)),
    Node(id = "1", label = "Reviewed output", NodeParams = NodeParams(x = 780, y = 160)),
    Node(
      id = "obstacle",
      label = "Independent service",
      NodeParams = NodeParams(x = 340, y = 90, width = 230, height = 240)
    )
  ),
  edges = list(
    Edge(
      id = "first",
      source = 1,
      target = "1",
      label = "Supplied dependency",
      EdgeParams = EdgeParams(routing = "orthogonal")
    ),
    Edge(
      id = "second",
      source = 1,
      target = "1",
      label = "Independent link",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(dash = "dashed")
    ),
    Edge(
      id = "back",
      source = "1",
      target = 1,
      label = "Explicit return",
      EdgeParams = EdgeParams(routing = "orthogonal")
    )
  ),
  id = "routing-52",
  title = "Routing around supplied geometry",
  ThemeParams = ThemeParams(mode = "ink"),
  EditorParams = EditorParams(inspector = FALSE),
  metadata = list("ulp" = 1.0000000000000002, "zero" = "-0", "scope" = "Illustrative supplied connections; no inference")
)

Save(diagram,"routing-52.json")
Export(diagram,"routing-52.html")
Export(diagram,"routing-52-reader.html",mode="reader")
Export(diagram,"routing-52.pptx")
