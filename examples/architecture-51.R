library(DiagramEngine)

diagram <- Diagram(
  nodes = list(
    Node(
      id = "ingress",
      label = "01 / INGRESS AND VALIDATION",
      NodeParams = NodeParams(x = 30, y = 40, width = 1100, height = 190, shape = "group"),
      NodeStyleParams = NodeStyleParams(border_width = 1, shadow = FALSE)
    ),
    Node(
      id = "core",
      label = "02 / RETAINED SERVICES",
      NodeParams = NodeParams(x = 30, y = 260, width = 1100, height = 190, shape = "group"),
      NodeStyleParams = NodeStyleParams(border_width = 1, shadow = FALSE)
    ),
    Node(
      id = "delivery",
      label = "03 / PUBLICATION AND OPERATIONS",
      NodeParams = NodeParams(x = 30, y = 480, width = 1100, height = 190, shape = "group"),
      NodeStyleParams = NodeStyleParams(border_width = 1, shadow = FALSE)
    ),
    Node(
      id = "client",
      label = "Prepared request",
      NodeParams = NodeParams(x = 35, y = 65, width = 200, height = 80, parent = "ingress"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "gateway",
      label = "API gateway",
      NodeParams = NodeParams(x = 350, y = 65, width = 200, height = 80, parent = "ingress"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "validate",
      label = "Validate contract",
      NodeParams = NodeParams(x = 700, y = 65, width = 200, height = 80, parent = "ingress"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "worker",
      label = "Revision worker / reviewed",
      NodeParams = NodeParams(x = 50, y = 80, width = 200, height = 80, parent = "core"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "store",
      label = "Immutable storage",
      NodeParams = NodeParams(x = 350, y = 65, width = 200, height = 80, shape = "ellipse", parent = "core"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "audit",
      label = "Audit trail",
      NodeParams = NodeParams(x = 700, y = 65, width = 200, height = 80, shape = "note", parent = "core"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "publish",
      label = "Publish retained result",
      NodeParams = NodeParams(x = 35, y = 65, width = 200, height = 80, parent = "delivery"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "reader",
      label = "Reader delivery",
      NodeParams = NodeParams(x = 350, y = 65, width = 200, height = 80, parent = "delivery"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "monitor",
      label = "Operational review",
      NodeParams = NodeParams(x = 700, y = 65, width = 200, height = 80, parent = "delivery"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    )
  ),
  edges = list(
    Edge(
      id = "a1",
      source = "client",
      target = "gateway",
      label = "Request",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "a2",
      source = "gateway",
      target = "validate",
      label = "Check",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "a3",
      source = "validate",
      target = "worker",
      label = "Admit",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = -33.4),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "a4",
      source = "worker",
      target = "store",
      label = "Persist",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "a5",
      source = "store",
      target = "audit",
      label = "Record",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "a6",
      source = "store",
      target = "publish",
      label = "Retained revision",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = -33.4),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "a7",
      source = "publish",
      target = "reader",
      label = "Deliver",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "a8",
      source = "reader",
      target = "monitor",
      label = "Observe",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    )
  ),
  id = "architecture-5",
  title = "A resilient publication platform",
  ThemeParams = ThemeParams(mode = "ink"),
  LayoutParams = LayoutParams(gap = 55, rank_gap = 105),
  EditorParams = EditorParams(inspector = FALSE, height = 850),
  ViewportParams = ViewportParams(x = 273.9126984126984, y = 5.269841269841265, zoom = 0.7682539682539683),
  metadata = list("scope" = "Illustrative supplied relationships; no analytical inference or execution", "quantity" = "1.0000000000000002", "zero" = "-0")
)

Save(diagram, "architecture-51.json")
Export(diagram, "architecture-51.html")
Export(diagram, "architecture-51.pptx")

Export(diagram, "architecture-51-reader.html", mode = "reader")
