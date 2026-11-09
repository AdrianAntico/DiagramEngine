library(DiagramEngine)

diagram <- Diagram(
  nodes = list(Node(
      id = "system",
      label = "ANALYTICAL WORKSPACE",
      NodeParams = NodeParams(x = 20, y = 30, width = 850, height = 340, shape = "group", parent = NULL, z_index = 0),
      NodeStyleParams = NodeStyleParams(fill = NULL, color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 14, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE),
      ImageParams = ImageParams(src = "", alt = "", fit = "contain"),
      ports = list(),
      metadata = structure(list(), names=character())
    ), Node(
      id = 1,
      label = "Prepared data",
      NodeParams = NodeParams(x = 35, y = 95, width = 180, height = 90, shape = "roundrect", parent = "system", z_index = 0),
      NodeStyleParams = NodeStyleParams(fill = NULL, color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 14, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE),
      ImageParams = ImageParams(src = "", alt = "", fit = "contain"),
      ports = list(Port(id = "out", side = "right", offset = 0.5, label = "rows", direction = "output")),
      metadata = list("scope" = "Supplied observations; no inference", "witness" = "1.0000000000000002")
    ), Node(
      id = "1",
      label = "Review & transform",
      NodeParams = NodeParams(x = 330, y = 95, width = 180, height = 90, shape = "roundrect", parent = "system", z_index = 0),
      NodeStyleParams = NodeStyleParams(fill = "#e5f4f3", color = "#203448", border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 14, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE),
      ImageParams = ImageParams(src = "", alt = "", fit = "contain"),
      ports = list(),
      metadata = structure(list(), names=character())
    ), Node(
      id = "report",
      label = "Reviewed report",
      NodeParams = NodeParams(x = 625, y = 95, width = 180, height = 90, shape = "roundrect", parent = "system", z_index = 0),
      NodeStyleParams = NodeStyleParams(fill = NULL, color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 14, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE),
      ImageParams = ImageParams(src = "", alt = "", fit = "contain"),
      ports = list(),
      metadata = structure(list(), names=character())
    ), Node(
      id = "note",
      label = "Declared relationships only.\nDiagramEngine does not execute this workflow.",
      NodeParams = NodeParams(x = 160, y = 410, width = 450, height = 70, shape = "note", parent = NULL, z_index = 0),
      NodeStyleParams = NodeStyleParams(fill = "#fff5d5", color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 12, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE),
      ImageParams = ImageParams(src = "", alt = "", fit = "contain"),
      ports = list(),
      metadata = structure(list(), names=character())
    )),
  edges = list(Edge(
      id = "prepare",
      source = 1,
      target = "1",
      label = "supplied rows",
      EdgeParams = EdgeParams(direction = "directed", routing = "orthogonal", arrowhead = "triangle", arrow_size = 8, source_port = "out", target_port = NULL, z_index = 0),
      EdgeStyleParams = EdgeStyleParams(color = NULL, width = 2, dash = "solid", font_size = 12, font_family = NULL, opacity = 1),
      metadata = structure(list(), names=character())
    ), Edge(
      id = "publish",
      source = "1",
      target = "report",
      label = "reviewed",
      EdgeParams = EdgeParams(direction = "directed", routing = "orthogonal", arrowhead = "triangle", arrow_size = 8, source_port = NULL, target_port = NULL, z_index = 0),
      EdgeStyleParams = EdgeStyleParams(color = NULL, width = 2, dash = "solid", font_size = 12, font_family = NULL, opacity = 1),
      metadata = structure(list(), names=character())
    )),
  id = "architecture",
  title = "From supplied inputs to a reviewed report",
  ThemeParams = ThemeParams(mode = "paper", accent = NULL, background = NULL, foreground = NULL, muted = NULL, grid_color = NULL, font_family = "Inter,system-ui,sans-serif"),
  LayoutParams = LayoutParams(algorithm = "dagre", direction = "LR", gap = 40, rank_gap = 80, columns = 3, snap = TRUE, grid = 20),
  EditorParams = EditorParams(editable = TRUE, toolbar = TRUE, inspector = TRUE, minimap = TRUE, height = 680),
  InteractionParams = InteractionParams(min_zoom = 0.15, max_zoom = 3, pan = TRUE, selection = TRUE, connectable = TRUE),
  ViewportParams = ViewportParams(x = 15, y = 25, zoom = 0.85),
  metadata = structure(list(), names=character())
)

Export(diagram, "architecture.html")
Save(diagram, "architecture.json")
