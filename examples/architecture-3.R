library(DiagramEngine)

diagram <- Diagram(
  nodes = list(
    Node(
      id = "boundary",
      label = "Publication service boundary",
      NodeParams = NodeParams(x = 0, y = 0, width = 2239.916015625, height = 412, shape = "group")
    ),
    Node(
      id = "ingress",
      label = "Ingest & verify",
      NodeParams = NodeParams(x = 28, y = 133, width = 1187.099609375, height = 186, shape = "group", parent = "boundary")
    ),
    Node(
      id = "delivery",
      label = "Publish & retain",
      NodeParams = NodeParams(x = 1359.537109375, y = 68, width = 852.37890625, height = 316, shape = "group", parent = "boundary")
    ),
    Node(
      id = "client",
      label = "Partner client (reviewed)",
      NodeParams = NodeParams(x = 28, y = 68, parent = "ingress"),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "gateway",
      label = "API gateway",
      NodeParams = NodeParams(x = 339.529296875, y = 68, parent = "ingress"),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "checks",
      label = "Schema & quality gates",
      NodeParams = NodeParams(x = 655.53515625, y = 68, parent = "ingress"),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "queue",
      label = "Verified queue",
      NodeParams = NodeParams(x = 979.099609375, y = 68, parent = "ingress"),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "worker",
      label = "Transformation worker",
      NodeParams = NodeParams(x = 28, y = 133, parent = "delivery"),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "store",
      label = "Versioned store",
      NodeParams = NodeParams(x = 344.10546875, y = 198, parent = "delivery"),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "api",
      label = "Publication API",
      NodeParams = NodeParams(x = 644.37890625, y = 198, parent = "delivery"),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "audit",
      label = "Audit ledger",
      NodeParams = NodeParams(x = 344.10546875, y = 68, parent = "delivery"),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "monitor",
      label = "Operational monitor",
      NodeParams = NodeParams(x = 2377.580078125, y = 161),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    )
  ),
  edges = list(
    Edge(
      id = "e0",
      source = "client",
      target = "gateway",
      label = "Submit",
      EdgeParams = EdgeParams(routing = "orthogonal")
    ),
    Edge(
      id = "e1",
      source = "gateway",
      target = "checks",
      label = "Validate",
      EdgeParams = EdgeParams(routing = "orthogonal")
    ),
    Edge(
      id = "e2",
      source = "checks",
      target = "queue",
      label = "Accepted",
      EdgeParams = EdgeParams(routing = "orthogonal")
    ),
    Edge(
      id = "e3",
      source = "queue",
      target = "worker",
      label = "Dispatch",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = 3.3999999999999773)
    ),
    Edge(
      id = "e4",
      source = "worker",
      target = "store",
      label = "Commit",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = 32.5)
    ),
    Edge(
      id = "e5",
      source = "store",
      target = "api",
      label = "Read",
      EdgeParams = EdgeParams(routing = "orthogonal")
    ),
    Edge(
      id = "e6",
      source = "worker",
      target = "audit",
      label = "Record",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = -32.5)
    ),
    Edge(
      id = "e7",
      source = "audit",
      target = "monitor",
      label = "Observe",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_x = 178.13671875, label_offset_y = 12.5)
    ),
    Edge(
      id = "e8",
      source = "api",
      target = "client",
      label = "Response",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_x = 167.3603515625, label_offset_y = -75.9)
    )
  ),
  id = "architecture3",
  title = "Publication service architecture",
  ThemeParams = ThemeParams(mode = "ink"),
  EditorParams = EditorParams(inspector = FALSE),
  ViewportParams = ViewportParams(x = 119, y = 99.26558995510435, zoom = 0.46958451478104685),
  metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
)

Export(diagram, "architecture-3.html")
Export(diagram, "architecture-3.pptx")
