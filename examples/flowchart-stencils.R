library(DiagramEngine)

diagram <- Diagram(
  nodes = list(
    Node(
      id = "terminator",
      label = "Start audit",
      NodeParams = NodeParams(x = 55, y = 80, shape = "terminator"),
      NodeStyleParams = NodeStyleParams(border_color = "#2192ab"),
      ports = list(Port(id = "in", side = "left", offset = 0.35, direction = "input", value_type = "Observation"), Port(id = "out", offset = 0.65, direction = "output", value_type = "Observation")),
      metadata = list("ulp" = 1.0000000000000002, "zero" = -0.0)
    ),
    Node(
      id = "input-output",
      label = "Read dataset",
      NodeParams = NodeParams(x = 305, y = 80, shape = "input-output"),
      NodeStyleParams = NodeStyleParams(border_color = "#2192ab"),
      ports = list(Port(id = "in", side = "left", offset = 0.35, direction = "input", value_type = "Observation"), Port(id = "out", offset = 0.65, direction = "output", value_type = "Observation")),
      metadata = list("ulp" = 1.0000000000000002, "zero" = -0.0)
    ),
    Node(
      id = "subprocess",
      label = "Validate batch",
      NodeParams = NodeParams(x = 555, y = 80, shape = "subprocess"),
      NodeStyleParams = NodeStyleParams(border_color = "#2192ab"),
      ports = list(Port(id = "in", side = "left", offset = 0.35, direction = "input", value_type = "Observation"), Port(id = "out", offset = 0.65, direction = "output", value_type = "Observation")),
      metadata = list("ulp" = 1.0000000000000002, "zero" = -0.0)
    ),
    Node(
      id = "internal-storage",
      label = "Store result",
      NodeParams = NodeParams(x = 55, y = 300, shape = "internal-storage"),
      NodeStyleParams = NodeStyleParams(border_color = "#2192ab"),
      ports = list(Port(id = "in", side = "left", offset = 0.35, direction = "input", value_type = "Observation"), Port(id = "out", offset = 0.65, direction = "output", value_type = "Observation")),
      metadata = list("ulp" = 1.0000000000000002, "zero" = -0.0)
    ),
    Node(
      id = "preparation",
      label = "Prepare report",
      NodeParams = NodeParams(x = 305, y = 300, shape = "preparation"),
      NodeStyleParams = NodeStyleParams(border_color = "#2192ab"),
      ports = list(Port(id = "in", side = "left", offset = 0.35, direction = "input", value_type = "Observation"), Port(id = "out", offset = 0.65, direction = "output", value_type = "Observation")),
      metadata = list("ulp" = 1.0000000000000002, "zero" = -0.0)
    ),
    Node(
      id = "off-page",
      label = "Next workflow",
      NodeParams = NodeParams(x = 555, y = 300, shape = "off-page"),
      NodeStyleParams = NodeStyleParams(border_color = "#2192ab"),
      ports = list(Port(id = "in", side = "left", offset = 0.35, direction = "input", value_type = "Observation"), Port(id = "out", offset = 0.65, direction = "output", value_type = "Observation")),
      metadata = list("ulp" = 1.0000000000000002, "zero" = -0.0)
    )
  ),
  edges = list(
    Edge(
      id = "link-0",
      source = "terminator",
      target = "input-output",
      EdgeParams = EdgeParams(routing = "orthogonal", source_port = "out", target_port = "in")
    ),
    Edge(
      id = "link-1",
      source = "input-output",
      target = "subprocess",
      EdgeParams = EdgeParams(routing = "orthogonal", source_port = "out", target_port = "in")
    ),
    Edge(
      id = "link-3",
      source = "internal-storage",
      target = "preparation",
      EdgeParams = EdgeParams(routing = "orthogonal", source_port = "out", target_port = "in")
    ),
    Edge(
      id = "link-4",
      source = "preparation",
      target = "off-page",
      EdgeParams = EdgeParams(routing = "orthogonal", source_port = "out", target_port = "in")
    )
  ),
  id = "flowchart-stencils",
  title = "Prepared-data flowchart",
  ThemeParams = ThemeParams(mode = "ink")
)
