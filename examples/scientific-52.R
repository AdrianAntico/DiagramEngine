library(DiagramEngine)

diagram <- Diagram(
  nodes = list(
    Node(
      id = "observe",
      label = "OBSERVE / SUPPLIED INPUTS",
      NodeParams = NodeParams(x = 30, y = 40, width = 1100, height = 190, shape = "group"),
      NodeStyleParams = NodeStyleParams(border_width = 1, shadow = FALSE)
    ),
    Node(
      id = "assess",
      label = "ASSESS / OWNER-PROVIDED RESULTS",
      NodeParams = NodeParams(x = 30, y = 265, width = 1100, height = 190, shape = "group"),
      NodeStyleParams = NodeStyleParams(border_width = 1, shadow = FALSE)
    ),
    Node(
      id = "communicate",
      label = "COMMUNICATE / PRESERVE QUALIFICATIONS",
      NodeParams = NodeParams(x = 30, y = 490, width = 1100, height = 190, shape = "group"),
      NodeStyleParams = NodeStyleParams(border_width = 1, shadow = FALSE)
    ),
    Node(
      id = "instrument",
      label = "Instrument records",
      NodeParams = NodeParams(x = 35, y = 65, width = 200, height = 80, parent = "observe"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "prepared",
      label = "Prepared observations / reviewed",
      NodeParams = NodeParams(x = 390, y = 80, width = 200, height = 80, parent = "observe"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "contract",
      label = "Units and provenance",
      NodeParams = NodeParams(x = 735, y = 65, width = 200, height = 80, shape = "note", parent = "observe"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "method",
      label = "Qualified owner method",
      NodeParams = NodeParams(x = 35, y = 65, width = 200, height = 80, parent = "assess"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "result",
      label = "Supplied estimates",
      NodeParams = NodeParams(x = 365, y = 65, width = 200, height = 80, parent = "assess"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "uncertainty",
      label = "Uncertainty supplied?",
      NodeParams = NodeParams(x = 735, y = 65, width = 200, height = 80, shape = "diamond", parent = "assess"),
      NodeStyleParams = NodeStyleParams(fill = "#fff8e8", border_color = "#b67a25", radius = 10)
    ),
    Node(
      id = "explain",
      label = "Scientific explanation",
      NodeParams = NodeParams(x = 35, y = 65, width = 200, height = 80, parent = "communicate"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "limits",
      label = "Record limitations",
      NodeParams = NodeParams(x = 365, y = 65, width = 200, height = 80, shape = "note", parent = "communicate"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "artifact",
      label = "Retained evidence",
      NodeParams = NodeParams(x = 735, y = 65, width = 200, height = 80, parent = "communicate"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    )
  ),
  edges = list(
    Edge(
      id = "s1",
      source = "instrument",
      target = "prepared",
      label = "Prepare",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "s2",
      source = "prepared",
      target = "contract",
      label = "Qualify",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "s3",
      source = "prepared",
      target = "method",
      label = "Explicit analysis",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = -33.4),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "s4",
      source = "method",
      target = "result",
      label = "Supplied output",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "s5",
      source = "result",
      target = "uncertainty",
      label = "Inspect",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "s6",
      source = "result",
      target = "explain",
      label = "Explain",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = -33.4),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "s7",
      source = "uncertainty",
      target = "limits",
      label = "Record scope",
      EdgeParams = EdgeParams(routing = "orthogonal", label_offset_y = -33.4),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "s8",
      source = "explain",
      target = "limits",
      label = "Qualify",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "s9",
      source = "limits",
      target = "artifact",
      label = "Retain",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    )
  ),
  id = "scientific-5",
  title = "An explicit analytical evidence workflow",
  LayoutParams = LayoutParams(gap = 55, rank_gap = 105),
  EditorParams = EditorParams(inspector = FALSE, height = 850),
  ViewportParams = ViewportParams(x = 280.875, y = 5.75, zoom = 0.75625),
  metadata = list("scope" = "Illustrative supplied relationships; no analytical inference or execution", "quantity" = "1.0000000000000002", "zero" = "-0")
)

Save(diagram, "scientific-52.json")
Export(diagram, "scientific-52.html")
Export(diagram, "scientific-52.pptx")

Export(diagram, "scientific-52-reader.html", mode = "reader")
