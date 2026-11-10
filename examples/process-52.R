library(DiagramEngine)

diagram <- Diagram(
  nodes = list(
    Node(
      id = "requestor",
      label = "REQUESTOR / DECLARE AND REVISE",
      NodeParams = NodeParams(x = 30, y = 40, width = 1100, height = 180, shape = "group"),
      NodeStyleParams = NodeStyleParams(border_width = 1, shadow = FALSE)
    ),
    Node(
      id = "analyst",
      label = "ANALYST / PREPARE AND REVIEW",
      NodeParams = NodeParams(x = 30, y = 250, width = 1100, height = 180, shape = "group"),
      NodeStyleParams = NodeStyleParams(border_width = 1, shadow = FALSE)
    ),
    Node(
      id = "reviewer",
      label = "GOVERNANCE / APPROVE AND RETAIN",
      NodeParams = NodeParams(x = 30, y = 460, width = 1100, height = 180, shape = "group"),
      NodeStyleParams = NodeStyleParams(border_width = 1, shadow = FALSE)
    ),
    Node(
      id = "request",
      label = "Declare evidence",
      NodeParams = NodeParams(x = 35, y = 65, width = 200, height = 80, parent = "requestor"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "clarify",
      label = "Clarify scope",
      NodeParams = NodeParams(x = 380, y = 65, width = 200, height = 80, parent = "requestor"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "revise",
      label = "Revise supplied inputs",
      NodeParams = NodeParams(x = 770, y = 65, width = 200, height = 80, parent = "requestor"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = 1,
      label = "Prepare observations",
      NodeParams = NodeParams(x = 35, y = 65, width = 200, height = 80, parent = "analyst"),
      NodeStyleParams = NodeStyleParams(border_width = 2.25, font_size = 15, font_weight = 700, radius = 14)
    ),
    Node(
      id = "1",
      label = "Review complete?",
      NodeParams = NodeParams(x = 380, y = 65, width = 200, height = 80, shape = "diamond", parent = "analyst"),
      NodeStyleParams = NodeStyleParams(fill = "#fff8e8", border_color = "#b67a25", border_width = 2.25, font_weight = 700, radius = 10)
    ),
    Node(
      id = "assemble",
      label = "Assemble evidence",
      NodeParams = NodeParams(x = 770, y = 65, width = 200, height = 80, parent = "analyst"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "approve",
      label = "Approve publication",
      NodeParams = NodeParams(x = 35, y = 65, width = 200, height = 80, parent = "reviewer"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "retain",
      label = "Retain revision",
      NodeParams = NodeParams(x = 380, y = 65, width = 200, height = 80, shape = "note", parent = "reviewer"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "release",
      label = "Deliver artifact",
      NodeParams = NodeParams(x = 770, y = 65, width = 200, height = 80, parent = "reviewer"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    )
  ),
  edges = list(
    Edge(
      id = "p1",
      source = "request",
      target = "clarify",
      label = "Scope",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "p2",
      source = "clarify",
      target = 1,
      label = "Prepare",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = -33.4),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "p3",
      source = 1,
      target = "1",
      label = "Check",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "p4",
      source = "1",
      target = "assemble",
      label = "Yes",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "p5",
      source = "1",
      target = "revise",
      label = "No",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = -33.4),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "p6",
      source = "revise",
      target = 1,
      label = "New revision",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = -33.4),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "p7",
      source = "assemble",
      target = "approve",
      label = "Submit",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = -33.4),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "p8",
      source = "approve",
      target = "retain",
      label = "Accept",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "p9",
      source = "retain",
      target = "release",
      label = "Deliver",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    )
  ),
  id = "process-5",
  title = "A multi-lane evidence review process",
  LayoutParams = LayoutParams(gap = 55, rank_gap = 105),
  EditorParams = EditorParams(inspector = FALSE, height = 850),
  ViewportParams = ViewportParams(x = 251.63333333333333, y = 3.7333333333333485, zoom = 0.8066666666666666),
  metadata = list("scope" = "Illustrative supplied relationships; no analytical inference or execution", "quantity" = "1.0000000000000002", "zero" = "-0")
)

Save(diagram, "process-52.json")
Export(diagram, "process-52.html")
Export(diagram, "process-52.pptx")

Export(diagram, "process-52-reader.html", mode = "reader")
