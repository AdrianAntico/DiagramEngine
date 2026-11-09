library(DiagramEngine)

diagram <- Diagram(
  nodes = list(
    Node(
      id = "root",
      label = "Product capabilities",
      NodeParams = NodeParams(x = 0, y = 0, width = 1033.4453125, height = 542, shape = "group")
    ),
    Node(
      id = "author",
      label = "Authoring",
      NodeParams = NodeParams(x = 28, y = 68, width = 236, height = 446, shape = "group", parent = "root")
    ),
    Node(
      id = "author0",
      label = "Typed source ? reviewed",
      NodeParams = NodeParams(x = 28, y = 68, parent = "author"),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "author1",
      label = "Visual editor",
      NodeParams = NodeParams(x = 28, y = 198, parent = "author"),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "author2",
      label = "Manual layout",
      NodeParams = NodeParams(x = 28, y = 328, parent = "author"),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "retain",
      label = "Persistence",
      NodeParams = NodeParams(x = 402.73046875, y = 68, width = 236, height = 446, shape = "group", parent = "root")
    ),
    Node(
      id = "retain0",
      label = "Native JSON",
      NodeParams = NodeParams(x = 28, y = 68, parent = "retain"),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "retain1",
      label = "Source regeneration",
      NodeParams = NodeParams(x = 28, y = 198, parent = "retain"),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "retain2",
      label = "Revision history",
      NodeParams = NodeParams(x = 28, y = 328, parent = "retain"),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "publish",
      label = "Publishing",
      NodeParams = NodeParams(x = 769.4453125, y = 68, width = 236, height = 446, shape = "group", parent = "root")
    ),
    Node(
      id = "publish0",
      label = "Interactive HTML",
      NodeParams = NodeParams(x = 28, y = 68, parent = "publish"),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "publish1",
      label = "Static SVG / PNG",
      NodeParams = NodeParams(x = 28, y = 198, parent = "publish"),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "publish2",
      label = "Editable PowerPoint",
      NodeParams = NodeParams(x = 28, y = 328, parent = "publish"),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    )
  ),
  edges = list(
    Edge(
      id = "a0",
      source = "author0",
      target = "retain0",
      label = "Preserve",
      EdgeParams = EdgeParams(label_offset_y = 156.8)
    ),
    Edge(
      id = "a1",
      source = "author1",
      target = "retain1",
      label = "Preserve",
      EdgeParams = EdgeParams(label_offset_y = -20)
    ),
    Edge(
      id = "a2",
      source = "author2",
      target = "retain2",
      label = "Preserve",
      EdgeParams = EdgeParams(label_offset_y = -196.8)
    ),
    Edge(
      id = "b0",
      source = "retain0",
      target = "publish0",
      label = "Project",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = 156.8)
    ),
    Edge(
      id = "b1",
      source = "retain1",
      target = "publish1",
      label = "Project",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = -20)
    ),
    Edge(
      id = "b2",
      source = "retain2",
      target = "publish2",
      label = "Project",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = -196.8)
    )
  ),
  id = "hierarchy3",
  title = "Nested product capability map",
  ThemeParams = ThemeParams(accent = "#6954b3"),
  EditorParams = EditorParams(inspector = FALSE),
  ViewportParams = ViewportParams(x = 406.93173431734317, y = 32, zoom = 0.6051660516605166),
  metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
)

Export(diagram, "hierarchy-3.html")
Export(diagram, "hierarchy-3.pptx")
