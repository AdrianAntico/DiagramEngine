library(DiagramEngine)

diagram <- Diagram(
  nodes = list(Node(
      id = "n0",
      label = "Receive",
      NodeParams = NodeParams(x = 0, y = 0, width = 180, height = 90, shape = "roundrect", parent = NULL, z_index = 0),
      NodeStyleParams = NodeStyleParams(fill = NULL, color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 14, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE, radius = 18),
      ImageParams = ImageParams(src = "", alt = "", fit = "contain"),
      ports = list(),
      metadata = list("supplied" = TRUE, "witness" = 1.0000000000000002)
    ), Node(
      id = "n1",
      label = "Validate",
      NodeParams = NodeParams(x = 220, y = 0, width = 180, height = 90, shape = "roundrect", parent = NULL, z_index = 0),
      NodeStyleParams = NodeStyleParams(fill = NULL, color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 14, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE, radius = 18),
      ImageParams = ImageParams(src = "", alt = "", fit = "contain"),
      ports = list(),
      metadata = list("supplied" = TRUE, "witness" = 1.0000000000000002)
    ), Node(
      id = "n2",
      label = "Review",
      NodeParams = NodeParams(x = 440, y = 0, width = 180, height = 90, shape = "diamond", parent = NULL, z_index = 0),
      NodeStyleParams = NodeStyleParams(fill = NULL, color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 14, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE, radius = 18),
      ImageParams = ImageParams(src = "", alt = "", fit = "contain"),
      ports = list(),
      metadata = list("supplied" = TRUE, "witness" = 1.0000000000000002)
    ), Node(
      id = "n3",
      label = "Revise",
      NodeParams = NodeParams(x = 0, y = 150, width = 180, height = 90, shape = "roundrect", parent = NULL, z_index = 0),
      NodeStyleParams = NodeStyleParams(fill = NULL, color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 14, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE, radius = 18),
      ImageParams = ImageParams(src = "", alt = "", fit = "contain"),
      ports = list(),
      metadata = list("supplied" = TRUE, "witness" = 1.0000000000000002)
    ), Node(
      id = "n4",
      label = "Approve",
      NodeParams = NodeParams(x = 220, y = 150, width = 180, height = 90, shape = "roundrect", parent = NULL, z_index = 0),
      NodeStyleParams = NodeStyleParams(fill = NULL, color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 14, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE, radius = 18),
      ImageParams = ImageParams(src = "", alt = "", fit = "contain"),
      ports = list(),
      metadata = list("supplied" = TRUE, "witness" = 1.0000000000000002)
    ), Node(
      id = "n5",
      label = "Publish",
      NodeParams = NodeParams(x = 440, y = 150, width = 180, height = 90, shape = "roundrect", parent = NULL, z_index = 0),
      NodeStyleParams = NodeStyleParams(fill = NULL, color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 14, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE, radius = 18),
      ImageParams = ImageParams(src = "", alt = "", fit = "contain"),
      ports = list(),
      metadata = list("supplied" = TRUE, "witness" = 1.0000000000000002)
    )),
  edges = list(Edge(
      id = "e0",
      source = "n0",
      target = "n1",
      label = "",
      EdgeParams = EdgeParams(direction = "directed", routing = "orthogonal", arrowhead = "triangle", arrow_size = 8, source_port = NULL, target_port = NULL, z_index = 0),
      EdgeStyleParams = EdgeStyleParams(color = NULL, width = 2, dash = "solid", font_size = 12, font_family = NULL, opacity = 1),
      metadata = structure(list(), names=character())
    ), Edge(
      id = "e1",
      source = "n1",
      target = "n2",
      label = "",
      EdgeParams = EdgeParams(direction = "directed", routing = "orthogonal", arrowhead = "triangle", arrow_size = 8, source_port = NULL, target_port = NULL, z_index = 0),
      EdgeStyleParams = EdgeStyleParams(color = NULL, width = 2, dash = "solid", font_size = 12, font_family = NULL, opacity = 1),
      metadata = structure(list(), names=character())
    ), Edge(
      id = "e2",
      source = "n2",
      target = "n3",
      label = "",
      EdgeParams = EdgeParams(direction = "directed", routing = "orthogonal", arrowhead = "triangle", arrow_size = 8, source_port = NULL, target_port = NULL, z_index = 0),
      EdgeStyleParams = EdgeStyleParams(color = NULL, width = 2, dash = "solid", font_size = 12, font_family = NULL, opacity = 1),
      metadata = structure(list(), names=character())
    ), Edge(
      id = "e3",
      source = "n3",
      target = "n2",
      label = "",
      EdgeParams = EdgeParams(direction = "directed", routing = "orthogonal", arrowhead = "triangle", arrow_size = 8, source_port = NULL, target_port = NULL, z_index = 0),
      EdgeStyleParams = EdgeStyleParams(color = NULL, width = 2, dash = "solid", font_size = 12, font_family = NULL, opacity = 1),
      metadata = structure(list(), names=character())
    ), Edge(
      id = "e4",
      source = "n2",
      target = "n4",
      label = "",
      EdgeParams = EdgeParams(direction = "directed", routing = "orthogonal", arrowhead = "triangle", arrow_size = 8, source_port = NULL, target_port = NULL, z_index = 0),
      EdgeStyleParams = EdgeStyleParams(color = NULL, width = 2, dash = "solid", font_size = 12, font_family = NULL, opacity = 1),
      metadata = structure(list(), names=character())
    ), Edge(
      id = "e5",
      source = "n4",
      target = "n5",
      label = "",
      EdgeParams = EdgeParams(direction = "directed", routing = "orthogonal", arrowhead = "triangle", arrow_size = 8, source_port = NULL, target_port = NULL, z_index = 0),
      EdgeStyleParams = EdgeStyleParams(color = NULL, width = 2, dash = "solid", font_size = 12, font_family = NULL, opacity = 1),
      metadata = structure(list(), names=character())
    )),
  id = "process",
  title = "Review and publish",
  ThemeParams = ThemeParams(mode = "paper", accent = NULL, background = NULL, foreground = NULL, muted = NULL, grid_color = NULL, font_family = "Inter,system-ui,sans-serif", node_background = NULL, selection_color = NULL),
  LayoutParams = LayoutParams(algorithm = "dagre", direction = "LR", gap = 40, rank_gap = 80, columns = 3, snap = TRUE, grid = 20, fit_groups = TRUE, padding = 28, header = 40),
  EditorParams = EditorParams(editable = TRUE, toolbar = TRUE, inspector = TRUE, minimap = TRUE, height = 680, palette = TRUE, grid_visible = TRUE, guides = TRUE),
  InteractionParams = InteractionParams(min_zoom = 0.15, max_zoom = 3, pan = TRUE, selection = TRUE, connectable = TRUE),
  ViewportParams = ViewportParams(x = 0, y = 0, zoom = 1),
  metadata = list("scope" = "Illustrative supplied relationships; no analytical computation")
)

Export(diagram, 'process.html')
Export(diagram, 'process.pptx')
