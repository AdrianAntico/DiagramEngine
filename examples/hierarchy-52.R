library(DiagramEngine)

diagram <- Diagram(
  nodes = list(
    Node(
      id = "platform",
      label = "PLATFORM / EXPLICIT DEPENDENCIES",
      NodeParams = NodeParams(x = 25, y = 30, width = 1150, height = 650, shape = "group"),
      NodeStyleParams = NodeStyleParams(border_width = 1, shadow = FALSE)
    ),
    Node(
      id = "author",
      label = "Authoring",
      NodeParams = NodeParams(x = 30, y = 75, width = 310, height = 500, shape = "group", parent = "platform"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "persist",
      label = "Persistence",
      NodeParams = NodeParams(x = 410, y = 75, width = 310, height = 500, shape = "group", parent = "platform"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "publish",
      label = "Publication",
      NodeParams = NodeParams(x = 790, y = 75, width = 310, height = 500, shape = "group", parent = "platform"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "code",
      label = "Typed source",
      NodeParams = NodeParams(x = 50, y = 70, width = 200, height = 80, parent = "author"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "editor",
      label = "Visual authoring / reviewed",
      NodeParams = NodeParams(x = 65, y = 215, width = 200, height = 80, parent = "author"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "geometry",
      label = "Manual geometry",
      NodeParams = NodeParams(x = 50, y = 340, width = 200, height = 80, parent = "author"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "json",
      label = "Native document",
      NodeParams = NodeParams(x = 50, y = 70, width = 200, height = 80, parent = "persist"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "history",
      label = "Undo history",
      NodeParams = NodeParams(x = 50, y = 205, width = 200, height = 80, parent = "persist"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "identities",
      label = "Stable identities",
      NodeParams = NodeParams(x = 50, y = 340, width = 200, height = 80, parent = "persist"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "html",
      label = "Interactive HTML",
      NodeParams = NodeParams(x = 50, y = 70, width = 200, height = 80, parent = "publish"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "pptx",
      label = "Editable PowerPoint",
      NodeParams = NodeParams(x = 50, y = 205, width = 200, height = 80, parent = "publish"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    ),
    Node(
      id = "svg",
      label = "Scoped SVG / PNG",
      NodeParams = NodeParams(x = 50, y = 340, width = 200, height = 80, parent = "publish"),
      NodeStyleParams = NodeStyleParams(border_width = 1.25, font_size = 15, radius = 14)
    )
  ),
  edges = list(
    Edge(
      id = "h1",
      source = "code",
      target = "json",
      label = "Reconstruct",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "h2",
      source = "editor",
      target = "json",
      label = "Save",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "h3",
      source = "geometry",
      target = "identities",
      label = "Preserve",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "h4",
      source = "json",
      target = "html",
      label = "Mount",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "h5",
      source = "json",
      target = "pptx",
      label = "Native objects",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    ),
    Edge(
      id = "h6",
      source = "identities",
      target = "svg",
      label = "Scoped export",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(width = 1.75, font_size = 11)
    )
  ),
  id = "hierarchy-5",
  title = "Dependency ownership and delivery boundaries",
  LayoutParams = LayoutParams(gap = 55, rank_gap = 105),
  EditorParams = EditorParams(inspector = FALSE, height = 850),
  ViewportParams = ViewportParams(x = 272.7307692307693, y = 13.661538461538498, zoom = 0.7446153846153846),
  metadata = list("scope" = "Illustrative supplied relationships; no analytical inference or execution", "quantity" = "1.0000000000000002", "zero" = "-0")
)

Save(diagram, "hierarchy-52.json")
Export(diagram, "hierarchy-52.html")
Export(diagram, "hierarchy-52.pptx")

Export(diagram, "hierarchy-52-reader.html", mode = "reader")
