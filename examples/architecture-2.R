library(DiagramEngine)

diagram <- Diagram(
  nodes = list(Node(
      id = "workspace",
      label = "System boundary",
      NodeParams = NodeParams(x = 30, y = 30, width = 750, height = 300, shape = "group", parent = NULL, z_index = 0),
      NodeStyleParams = NodeStyleParams(fill = NULL, color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 14, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE, radius = 12),
      ImageParams = ImageParams(src = "", alt = "", fit = "contain"),
      ports = list(),
      metadata = structure(list(), names=character())
    ), Node(
      id = "n0",
      label = "Client",
      NodeParams = NodeParams(x = 220, y = 0, width = 180, height = 90, shape = "roundrect", parent = "workspace", z_index = 0),
      NodeStyleParams = NodeStyleParams(fill = NULL, color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 14, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE, radius = 18),
      ImageParams = ImageParams(src = "", alt = "", fit = "contain"),
      ports = list(),
      metadata = list("supplied" = TRUE, "witness" = 1.0000000000000002)
    ), Node(
      id = "n1",
      label = "API gateway",
      NodeParams = NodeParams(x = 440, y = 0, width = 180, height = 90, shape = "roundrect", parent = "workspace", z_index = 0),
      NodeStyleParams = NodeStyleParams(fill = NULL, color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 14, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE, radius = 18),
      ImageParams = ImageParams(src = "", alt = "", fit = "contain"),
      ports = list(),
      metadata = list("supplied" = TRUE, "witness" = 1.0000000000000002)
    ), Node(
      id = "n2",
      label = "Compute",
      NodeParams = NodeParams(x = 0, y = 150, width = 180, height = 90, shape = "roundrect", parent = "workspace", z_index = 0),
      NodeStyleParams = NodeStyleParams(fill = NULL, color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 14, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE, radius = 18),
      ImageParams = ImageParams(src = "", alt = "", fit = "contain"),
      ports = list(),
      metadata = list("supplied" = TRUE, "witness" = 1.0000000000000002)
    ), Node(
      id = "n3",
      label = "Store",
      NodeParams = NodeParams(x = 220, y = 150, width = 180, height = 90, shape = "roundrect", parent = "workspace", z_index = 0),
      NodeStyleParams = NodeStyleParams(fill = NULL, color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 14, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE, radius = 18),
      ImageParams = ImageParams(src = "", alt = "", fit = "contain"),
      ports = list(),
      metadata = list("supplied" = TRUE, "witness" = 1.0000000000000002)
    ), Node(
      id = "n4",
      label = "Audit",
      NodeParams = NodeParams(x = 440, y = 150, width = 180, height = 90, shape = "roundrect", parent = "workspace", z_index = 0),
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
      source = "n2",
      target = "n4",
      label = "",
      EdgeParams = EdgeParams(direction = "directed", routing = "orthogonal", arrowhead = "triangle", arrow_size = 8, source_port = NULL, target_port = NULL, z_index = 0),
      EdgeStyleParams = EdgeStyleParams(color = NULL, width = 2, dash = "solid", font_size = 12, font_family = NULL, opacity = 1),
      metadata = structure(list(), names=character())
    )),
  id = "architecture",
  title = "Service architecture",
  ThemeParams = ThemeParams(mode = "ink", accent = NULL, background = NULL, foreground = NULL, muted = NULL, grid_color = NULL, font_family = "Inter,system-ui,sans-serif", node_background = NULL, selection_color = NULL),
  LayoutParams = LayoutParams(algorithm = "dagre", direction = "LR", gap = 40, rank_gap = 80, columns = 3, snap = TRUE, grid = 20, fit_groups = TRUE, padding = 28, header = 40),
  EditorParams = EditorParams(editable = TRUE, toolbar = TRUE, inspector = TRUE, minimap = TRUE, height = 680, palette = TRUE, grid_visible = TRUE, guides = TRUE),
  InteractionParams = InteractionParams(min_zoom = 0.15, max_zoom = 3, pan = TRUE, selection = TRUE, connectable = TRUE),
  ViewportParams = ViewportParams(x = 0, y = 0, zoom = 1),
  metadata = list("scope" = "Illustrative supplied relationships; no analytical computation")
)

Export(diagram, 'architecture.html')
Export(diagram, 'architecture.pptx')
