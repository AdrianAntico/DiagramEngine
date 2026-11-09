library(DiagramEngine)

diagram <- Diagram(
  nodes = list(
    Node(
      id = "d0",
      label = "Collect ? reviewed",
      NodeParams = NodeParams(x = 0, y = 153.4),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "d1",
      label = "Provenance",
      NodeParams = NodeParams(x = 0, y = 0),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "d2",
      label = "Schema",
      NodeParams = NodeParams(x = 310.9140625, y = 0),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "d3",
      label = "Quality",
      NodeParams = NodeParams(x = 310.9140625, y = 176.8),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "d4",
      label = "Audit",
      NodeParams = NodeParams(x = 310.9140625, y = 306.8),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "d5",
      label = "Queue",
      NodeParams = NodeParams(x = 621.828125, y = 0),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "d6",
      label = "Validate",
      NodeParams = NodeParams(x = 621.828125, y = 223.60000000000002),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "d7",
      label = "Model service",
      NodeParams = NodeParams(x = 932.7421875, y = 44.19999999999999),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "d8",
      label = "Publish API",
      NodeParams = NodeParams(x = 1243.65625, y = 153.4),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "d9",
      label = "Search index",
      NodeParams = NodeParams(x = 1243.65625, y = 20.799999999999983),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "d10",
      label = "Monitor",
      NodeParams = NodeParams(x = 1554.5703125, y = 0),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "d11",
      label = "Archive",
      NodeParams = NodeParams(x = 1865.484375, y = 103.5),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    )
  ),
  edges = list(
    Edge(
      id = "e0",
      source = "d0",
      target = "d2",
      label = "Read",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = 11.700000000000003)
    ),
    Edge(
      id = "e1",
      source = "d0",
      target = "d3",
      label = "Check",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = 11.699999999999989)
    ),
    Edge(
      id = "e2",
      source = "d1",
      target = "d2",
      label = "Record",
      EdgeParams = EdgeParams(routing = "orthogonal")
    ),
    Edge(
      id = "e3",
      source = "d1",
      target = "d4",
      label = "Read",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = 153.4)
    ),
    Edge(
      id = "e4",
      source = "d2",
      target = "d5",
      label = "Check",
      EdgeParams = EdgeParams(routing = "orthogonal")
    ),
    Edge(
      id = "e5",
      source = "d3",
      target = "d5",
      label = "Record",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = 46.80000000000001)
    ),
    Edge(id = "e6", source = "d3", target = "d6", label = "Read", EdgeParams = EdgeParams(routing = "orthogonal")),
    Edge(
      id = "e7",
      source = "d4",
      target = "d6",
      label = "Check",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = 41.599999999999966)
    ),
    Edge(
      id = "e8",
      source = "d5",
      target = "d7",
      label = "Record",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = -22.099999999999994)
    ),
    Edge(
      id = "e9",
      source = "d6",
      target = "d7",
      label = "Read",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = 87.1)
    ),
    Edge(
      id = "e10",
      source = "d6",
      target = "d8",
      label = "Check",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = 70.5)
    ),
    Edge(
      id = "e11",
      source = "d7",
      target = "d8",
      label = "Record",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = 31.19999999999999)
    ),
    Edge(
      id = "e12",
      source = "d7",
      target = "d9",
      label = "Read",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = -11.700000000000003)
    ),
    Edge(
      id = "e13",
      source = "d8",
      target = "d10",
      label = "Check",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = 29.90000000000002)
    ),
    Edge(
      id = "e14",
      source = "d9",
      target = "d10",
      label = "Record",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = -10.399999999999991)
    ),
    Edge(
      id = "e15",
      source = "d8",
      target = "d11",
      label = "Read",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = 83.75)
    ),
    Edge(
      id = "e16",
      source = "d9",
      target = "d11",
      label = "Check",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = 103.25000000000001)
    ),
    Edge(
      id = "e17",
      source = "d10",
      target = "d11",
      label = "Record",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = -51.75)
    )
  ),
  id = "dependency3",
  title = "Data product delivery dependencies",
  ThemeParams = ThemeParams(mode = "ink"),
  EditorParams = EditorParams(inspector = FALSE),
  ViewportParams = ViewportParams(x = 119, y = 79.51003658974416, zoom = 0.5871469929952411),
  metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
)

Export(diagram, "dependency-3.html")
Export(diagram, "dependency-3.pptx")
