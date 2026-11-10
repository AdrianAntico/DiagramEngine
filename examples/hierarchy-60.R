library(DiagramEngine)

diagram <- Diagram(
  nodes = list(
    Node(
      id = "domain",
      label = "Authored domain model",
      NodeParams = NodeParams(x = 0, y = 0, width = 80, height = 120, shape = "group")
    ),
    Node(
      id = "document",
      label = "Diagram",
      NodeParams = NodeParams(x = 220, y = 0, width = 300, height = 210, shape = "rectangle", parent = "domain"),
      NodeContentParams = NodeContentParams(kind = "uml-class", details = "+ id: supplied identity\n+ metadata: finite JSON", footer = "+ inspect()\n+ save()", stereotype = "aggregate"),
      metadata = list("supplied_id" = "document")
    ),
    Node(
      id = "component",
      label = "Component",
      NodeParams = NodeParams(x = 440, y = 0, width = 300, height = 210, shape = "rectangle", parent = "domain"),
      NodeContentParams = NodeContentParams(kind = "uml-class", details = "+ id: integer | string\n+ position: binary64", footer = "+ update()"),
      metadata = list("supplied_id" = "component")
    ),
    Node(
      id = "node",
      label = "Node",
      NodeParams = NodeParams(x = 0, y = 150, width = 300, height = 210, shape = "rectangle", parent = "domain"),
      NodeContentParams = NodeContentParams(kind = "uml-class", details = "+ parent: group identity\n+ ports: supplied declarations", footer = "+ move() / resize()"),
      metadata = list("supplied_id" = "node")
    ),
    Node(
      id = "edge",
      label = "Connection",
      NodeParams = NodeParams(x = 220, y = 150, width = 300, height = 210, shape = "rectangle", parent = "domain"),
      NodeContentParams = NodeContentParams(kind = "uml-class", details = "+ source: stable identity\n+ target: stable identity", footer = "+ reconnect()"),
      metadata = list("supplied_id" = "edge")
    ),
    Node(
      id = "source",
      label = "Code artifact",
      NodeParams = NodeParams(x = 440, y = 150, width = 300, height = 210, shape = "rectangle"),
      NodeContentParams = NodeContentParams(kind = "uml-class", details = "+ language: R | Python\n+ source: literal text", footer = "+ reconstruct()"),
      metadata = list("supplied_id" = "source")
    )
  ),
  edges = list(
    Edge(
      id = "owns",
      source = "document",
      target = "component",
      label = "owns supplied components",
      EdgeParams = EdgeParams(routing = "orthogonal")
    ),
    Edge(
      id = "node-type",
      source = "component",
      target = "node",
      label = "declared node role",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(dash = "dashed")
    ),
    Edge(
      id = "edge-type",
      source = "component",
      target = "edge",
      label = "declared connection role",
      EdgeParams = EdgeParams(routing = "orthogonal"),
      EdgeStyleParams = EdgeStyleParams(dash = "dashed")
    ),
    Edge(
      id = "code",
      source = "document",
      target = "source",
      label = "readable reconstruction",
      EdgeParams = EdgeParams(routing = "orthogonal")
    )
  ),
  id = "hierarchy-60",
  title = "UML classes and declared dependencies",
  LayoutParams = LayoutParams(algorithm = "elk-layered", direction = "TB", gap = 48, rank_gap = 100),
  EditorParams = EditorParams(inspector = FALSE, height = 900),
  metadata = list("scope" = "Illustrative supplied technical structure, not analytical findings or executable workflow", "precision" = "Exact supplied values and identities; no inferred relationships")
)

args <- commandArgs(TRUE)
output <- if(length(args))args[[1]] else "."
dir.create(output,recursive=TRUE,showWarnings=FALSE)
diagram <- Arrange(diagram)
print(Inspect(diagram)$nodes)
Save(diagram,file.path(output,"hierarchy.json"))
Export(diagram,file.path(output,"hierarchy.html"),mode="reader")
Export(diagram,file.path(output,"hierarchy-author.html"))
Export(diagram,file.path(output,"hierarchy.pptx"))
Export(diagram,file.path(output,"hierarchy.drawio"))
Export(diagram,file.path(output,"hierarchy.mmd"))
Export(diagram,file.path(output,"hierarchy.dot"))
