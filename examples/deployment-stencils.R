library(DiagramEngine)

diagram <- Diagram(
  nodes = list(
    Node(
      id = "intake",
      label = "Enter supplied values",
      NodeParams = NodeParams(x = 35, y = 135, width = 183, height = 96, shape = "manual-input"),
      ports = list(Port(id = "input", side = "left", direction = "input", value_type = "record"), Port(id = "output", direction = "output", value_type = "record")),
      metadata = list("zero" = -0.0, "ulp" = 1.0000000000000002)
    ),
    Node(
      id = "review",
      label = "Review observed rows",
      NodeParams = NodeParams(x = 303, y = 135, width = 183, height = 96, shape = "manual-operation"),
      ports = list(Port(id = "input", side = "left", direction = "input", value_type = "record"), Port(id = "output", direction = "output", value_type = "record"))
    ),
    Node(
      id = "relay",
      label = "Cloud boundary",
      NodeParams = NodeParams(x = 570, y = 135, width = 183, height = 96, shape = "cloud"),
      ports = list(Port(id = "input", side = "left", direction = "input", value_type = "record"), Port(id = "output", direction = "output", value_type = "record"))
    ),
    Node(
      id = "archive",
      label = "Store record",
      NodeParams = NodeParams(x = 850, y = 135, width = 183, height = 96, shape = "database"),
      ports = list(Port(id = "input", side = "left", direction = "input", value_type = "record"), Port(id = "output", direction = "output", value_type = "record"))
    )
  ),
  edges = list(
    Edge(
      id = 1,
      source = "intake",
      target = "review",
      EdgeParams = EdgeParams(routing = "orthogonal", source_port = "output", target_port = "input")
    ),
    Edge(
      id = 2,
      source = "review",
      target = "relay",
      EdgeParams = EdgeParams(routing = "orthogonal", source_port = "output", target_port = "input")
    ),
    Edge(
      id = 3,
      source = "relay",
      target = "archive",
      EdgeParams = EdgeParams(routing = "orthogonal", source_port = "output", target_port = "input")
    )
  ),
  id = "deployment-standards",
  title = "Prepared records across a cloud boundary",
  ThemeParams = ThemeParams(mode = "ink"),
  EditorParams = EditorParams(inspector = FALSE, height = 640),
  ViewportParams = ViewportParams(zoom = 0.95)
)
