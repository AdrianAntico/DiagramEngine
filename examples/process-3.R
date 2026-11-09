library(DiagramEngine)

diagram <- Diagram(
  nodes = list(
    Node(
      id = "p0",
      label = "Receive request (reviewed)",
      NodeParams = NodeParams(x = 0, y = 28.30000000000001),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "p1",
      label = "Record provenance",
      NodeParams = NodeParams(x = 316.6796875, y = 28.30000000000001),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "p2",
      label = "Validate schema",
      NodeParams = NodeParams(x = 628.6953125, y = 27.30000000000001, height = 92, shape = "diamond"),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "p3",
      label = "Review quality",
      NodeParams = NodeParams(x = 928.25390625, y = 140.1),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "p4",
      label = "Owner review",
      NodeParams = NodeParams(x = 1238.95703125, y = 140.1, shape = "diamond"),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "p5",
      label = "Revise submission",
      NodeParams = NodeParams(x = 2486.15234375, y = 30.900000000000006),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "p6",
      label = "Approve version",
      NodeParams = NodeParams(x = 1558.033203125, y = 140.1),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "p7",
      label = "Prepare publication",
      NodeParams = NodeParams(x = 1872.80859375, y = 140.1),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "p8",
      label = "Check accessibility",
      NodeParams = NodeParams(x = 2178.8125, y = 139.1, height = 92, shape = "diamond"),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "p9",
      label = "Publish artifact",
      NodeParams = NodeParams(x = 2486.15234375, y = 193.1),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "p10",
      label = "Record release",
      NodeParams = NodeParams(x = 2797.06640625, y = 193.1),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    ),
    Node(
      id = "p11",
      label = "Monitor delivery",
      NodeParams = NodeParams(x = 3114.73046875, y = 193.1),
      metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
    )
  ),
  edges = list(
    Edge(
      id = "e0",
      source = "p0",
      target = "p1",
      label = "Register",
      EdgeParams = EdgeParams(routing = "orthogonal")
    ),
    Edge(
      id = "e1",
      source = "p1",
      target = "p2",
      label = "Inspect",
      EdgeParams = EdgeParams(routing = "orthogonal")
    ),
    Edge(
      id = "e2",
      source = "p2",
      target = "p3",
      label = "Valid",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = 55.900000000000006)
    ),
    Edge(
      id = "e3",
      source = "p2",
      target = "p5",
      label = "Refuse",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_x = 0.609375, label_offset_y = -16.400000000000006)
    ),
    Edge(
      id = "e4",
      source = "p3",
      target = "p4",
      label = "Review",
      EdgeParams = EdgeParams(routing = "orthogonal")
    ),
    Edge(
      id = "e5",
      source = "p4",
      target = "p5",
      label = "Revise",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_x = 10.25390625, label_offset_y = 143)
    ),
    Edge(
      id = "e6",
      source = "p5",
      target = "p2",
      label = "Resubmit",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_x = 0.609375, label_offset_y = -63.20000000000001)
    ),
    Edge(
      id = "e7",
      source = "p4",
      target = "p6",
      label = "Approve",
      EdgeParams = EdgeParams(routing = "orthogonal")
    ),
    Edge(
      id = "e8",
      source = "p6",
      target = "p7",
      label = "Prepare",
      EdgeParams = EdgeParams(routing = "orthogonal")
    ),
    Edge(
      id = "e9",
      source = "p7",
      target = "p8",
      label = "Check",
      EdgeParams = EdgeParams(routing = "orthogonal")
    ),
    Edge(
      id = "e10",
      source = "p8",
      target = "p5",
      label = "Repair",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = -10.400000000000006)
    ),
    Edge(
      id = "e11",
      source = "p8",
      target = "p9",
      label = "Ready",
      EdgeParams = EdgeParams(routing = "orthogonal")
    ),
    Edge(
      id = "e12",
      source = "p9",
      target = "p10",
      label = "Record",
      EdgeParams = EdgeParams(routing = "orthogonal")
    ),
    Edge(
      id = "e13",
      source = "p10",
      target = "p11",
      label = "Observe",
      EdgeParams = EdgeParams(routing = "orthogonal")
    )
  ),
  id = "process3",
  title = "Review, revise and publish",
  EditorParams = EditorParams(inspector = FALSE),
  ViewportParams = ViewportParams(x = 119, y = 139.42626756029694, zoom = 0.3645214719053033),
  metadata = list("quantity" = "1.0000000000000002", "zero" = "-0", "qualification" = "Illustrative supplied workflow; no scientific inference")
)

Export(diagram, "process-3.html")
Export(diagram, "process-3.pptx")
