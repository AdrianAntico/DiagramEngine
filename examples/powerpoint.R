library(DiagramEngine)

diagram <- Diagram(
  nodes = list(Node(
      id = "group",
      label = "Architecture",
      NodeParams = NodeParams(x = 0, y = 0, width = 670, height = 360, shape = "group", parent = NULL, z_index = 0),
      NodeStyleParams = NodeStyleParams(fill = NULL, color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 14, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE),
      ImageParams = ImageParams(src = "", alt = "", fit = "contain"),
      ports = list(),
      metadata = structure(list(), names=character())
    ), Node(
      id = 1,
      label = "Supplied observations",
      NodeParams = NodeParams(x = 30, y = 65, width = 220, height = 90, shape = "roundrect", parent = "group", z_index = 0),
      NodeStyleParams = NodeStyleParams(fill = NULL, color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 14, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE),
      ImageParams = ImageParams(src = "", alt = "", fit = "contain"),
      ports = list(),
      metadata = list("ulp" = 1.0000000000000002, "witness" = "-0")
    ), Node(
      id = "1",
      label = "Validate\nUnicode \u03bb",
      NodeParams = NodeParams(x = 380, y = 65, width = 220, height = 90, shape = "diamond", parent = "group", z_index = 0),
      NodeStyleParams = NodeStyleParams(fill = "#E7F7F1", color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 17, font_family = "Arial", font_weight = 600, opacity = 1, shadow = TRUE),
      ImageParams = ImageParams(src = "", alt = "", fit = "contain"),
      ports = list(),
      metadata = structure(list(), names=character())
    ), Node(
      id = "nested",
      label = "Nested container",
      NodeParams = NodeParams(x = 40, y = 200, width = 560, height = 135, shape = "group", parent = "group", z_index = 0),
      NodeStyleParams = NodeStyleParams(fill = NULL, color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 14, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE),
      ImageParams = ImageParams(src = "", alt = "", fit = "contain"),
      ports = list(),
      metadata = structure(list(), names=character())
    ), Node(
      id = "out",
      label = "Published model",
      NodeParams = NodeParams(x = 30, y = 40, width = 230, height = 65, shape = "note", parent = "nested", z_index = 0),
      NodeStyleParams = NodeStyleParams(fill = NULL, color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 14, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE),
      ImageParams = ImageParams(src = "", alt = "", fit = "contain"),
      ports = list(),
      metadata = structure(list(), names=character())
    ), Node(
      id = "review",
      label = "Review long label: exact supplied data",
      NodeParams = NodeParams(x = 760, y = 150, width = 270, height = 120, shape = "ellipse", parent = NULL, z_index = 0),
      NodeStyleParams = NodeStyleParams(fill = NULL, color = "#532C71", border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 18, font_family = "Calibri", font_weight = 600, opacity = 1, shadow = TRUE),
      ImageParams = ImageParams(src = "", alt = "", fit = "contain"),
      ports = list(),
      metadata = structure(list(), names=character())
    )),
  edges = list(Edge(
      id = "e1",
      source = 1,
      target = "1",
      label = "inspect",
      EdgeParams = EdgeParams(direction = "directed", routing = "straight", arrowhead = "triangle", arrow_size = 8, source_port = NULL, target_port = NULL, z_index = 0),
      EdgeStyleParams = EdgeStyleParams(color = NULL, width = 2, dash = "solid", font_size = 12, font_family = NULL, opacity = 1),
      metadata = structure(list(), names=character())
    ), Edge(
      id = "e2",
      source = "1",
      target = "out",
      label = "transform",
      EdgeParams = EdgeParams(direction = "bidirectional", routing = "orthogonal", arrowhead = "circle", arrow_size = 8, source_port = NULL, target_port = NULL, z_index = 0),
      EdgeStyleParams = EdgeStyleParams(color = NULL, width = 2, dash = "dashed", font_size = 12, font_family = NULL, opacity = 1),
      metadata = structure(list(), names=character())
    ), Edge(
      id = "e3",
      source = "out",
      target = "review",
      label = "review",
      EdgeParams = EdgeParams(direction = "directed", routing = "curve", arrowhead = "arrow", arrow_size = 8, source_port = NULL, target_port = NULL, z_index = 0),
      EdgeStyleParams = EdgeStyleParams(color = NULL, width = 2, dash = "solid", font_size = 12, font_family = NULL, opacity = 1),
      metadata = structure(list(), names=character())
    )),
  id = "pptx-fixture",
  title = "DiagramEngine editable architecture",
  ThemeParams = ThemeParams(mode = "paper", accent = NULL, background = NULL, foreground = NULL, muted = NULL, grid_color = NULL, font_family = "Arial"),
  LayoutParams = LayoutParams(algorithm = "dagre", direction = "LR", gap = 40, rank_gap = 80, columns = 3, snap = TRUE, grid = 20),
  EditorParams = EditorParams(editable = TRUE, toolbar = TRUE, inspector = TRUE, minimap = TRUE, height = 680),
  InteractionParams = InteractionParams(min_zoom = 0.15, max_zoom = 3, pan = TRUE, selection = TRUE, connectable = TRUE),
  ViewportParams = ViewportParams(x = 0, y = 0, zoom = 1),
  metadata = structure(list(), names=character())
)

Export(diagram, "editable-architecture.pptx")
Save(diagram, "editable-architecture.json")
