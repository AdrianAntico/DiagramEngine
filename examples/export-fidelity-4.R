library(DiagramEngine)

diagram <- Diagram(
  nodes = list(
    Node(
      id = "group",
      label = "Evidence review",
      NodeParams = NodeParams(x = 30, y = 30, width = 680, height = 280, shape = "group")
    ),
    Node(
      id = 1,
      label = "Supplied observations",
      NodeParams = NodeParams(x = 30, y = 65, width = 210, height = 85, parent = "group"),
      metadata = list("ulp" = 1.0000000000000002)
    ),
    Node(
      id = "1",
      label = "Review \u03bb",
      NodeParams = NodeParams(x = 380, y = 65, width = 220, height = 85, parent = "group")
    ),
    Node(
      id = "out",
      label = "Retained publication",
      NodeParams = NodeParams(x = 800, y = 110, width = 220, height = 85)
    )
  ),
  edges = list(
    Edge(
      id = "shared-edge",
      source = 1,
      target = "1",
      label = "Supplied / reviewed",
      EdgeParams = EdgeParams(label_offset_y = -190)
    ),
    Edge(
      id = "shared-edge-2",
      source = "1",
      target = "out",
      label = "Exact metadata retained",
      EdgeParams = EdgeParams(direction = "bidirectional", routing = "orthogonal", label_offset_x = 450, label_offset_y = 270),
      EdgeStyleParams = EdgeStyleParams(color = "#b95b34")
    )
  ),
  id = "same-document-id",
  title = "Caption placement and export fidelity",
  EditorParams = EditorParams(height = 740),
  metadata = list("scope" = "Illustrative supplied relationships; no scientific inference", "quantity" = "1.0000000000000002", "zero" = "-0")
)

Export(diagram, 'r-fidelity-4.html')
Export(diagram, 'r.pptx')
Save(diagram, 'r-fixture.json')
