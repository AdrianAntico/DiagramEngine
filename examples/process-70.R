library(DiagramEngine)

diagram <- Diagram(
  nodes = list(
    Node(
      id = "prepare",
      label = "Preparation",
      NodeParams = NodeParams(x = 0, y = 0, width = 80, height = 120, shape = "group")
    ),
    Node(
      id = "approve",
      label = "Review",
      NodeParams = NodeParams(x = 220, y = 0, width = 80, height = 120, shape = "group")
    ),
    Node(
      id = "start",
      label = "Start",
      NodeParams = NodeParams(x = 440, y = 0, width = 90, shape = "ellipse", parent = "prepare"),
      NodeContentParams = NodeContentParams(kind = "bpmn-start"),
      ports = list(Port(id = "out", side = "bottom", direction = "output", value_type = "Control", max_connections = 1)),
      metadata = list("supplied_id" = "start")
    ),
    Node(
      id = "collect",
      label = "Collect supplied rows",
      NodeParams = NodeParams(x = 0, y = 150, width = 201, height = 130, parent = "prepare"),
      NodeContentParams = NodeContentParams(kind = "bpmn-task", details = "Prepare identifiers\nRetain numeric values"),
      ports = list(Port(id = "in", side = "top", direction = "input", value_type = "Control", max_connections = 1), Port(id = "out", side = "bottom", direction = "output", value_type = "Control", max_connections = 1)),
      metadata = list("supplied_id" = "collect")
    ),
    Node(
      id = "check",
      label = "Check the contract",
      NodeParams = NodeParams(x = 220, y = 150, width = 276, height = 115, parent = "approve"),
      NodeContentParams = NodeContentParams(kind = "bpmn-task", details = "Inspect source-specific claims\nDo not infer missing facts"),
      ports = list(Port(id = "in", side = "top", direction = "input", value_type = "Control", max_connections = 2), Port(id = "out", side = "bottom", direction = "output", value_type = "Control", max_connections = 1)),
      metadata = list("supplied_id" = "check")
    ),
    Node(
      id = "decision",
      label = "Approved?",
      NodeParams = NodeParams(x = 440, y = 150, width = 140, height = 140, shape = "diamond", parent = "approve"),
      NodeContentParams = NodeContentParams(kind = "bpmn-gateway"),
      ports = list(Port(id = "in", side = "top", direction = "input", value_type = "Control", max_connections = 1), Port(id = "out", side = "bottom", direction = "output", value_type = "Control", max_connections = 2)),
      metadata = list("supplied_id" = "decision")
    ),
    Node(
      id = "revise",
      label = "Revise presentation",
      NodeParams = NodeParams(x = 0, y = 300, width = 251, height = 100, parent = "prepare"),
      NodeContentParams = NodeContentParams(kind = "bpmn-task", details = "Preserve scientific meaning"),
      ports = list(Port(id = "in", side = "top", direction = "input", value_type = "Control", max_connections = 1), Port(id = "out", side = "bottom", direction = "output", value_type = "Control", max_connections = 1)),
      metadata = list("supplied_id" = "revise")
    ),
    Node(
      id = "publish",
      label = "Publish artifact",
      NodeParams = NodeParams(x = 220, y = 300, width = 218, height = 115, parent = "approve"),
      NodeContentParams = NodeContentParams(kind = "bpmn-task", details = "Save native source\nExport editable objects"),
      ports = list(Port(id = "in", side = "top", direction = "input", value_type = "Control", max_connections = 1), Port(id = "out", side = "bottom", direction = "output", value_type = "Control", max_connections = 1)),
      metadata = list("supplied_id" = "publish")
    ),
    Node(
      id = "end",
      label = "End",
      NodeParams = NodeParams(x = 440, y = 300, width = 90, shape = "ellipse", parent = "approve"),
      NodeContentParams = NodeContentParams(kind = "bpmn-end"),
      ports = list(Port(id = "in", side = "top", direction = "input", value_type = "Control", max_connections = 1)),
      metadata = list("supplied_id" = "end")
    )
  ),
  edges = list(
    Edge(
      id = "s",
      source = "start",
      target = "collect",
      EdgeParams = EdgeParams(routing = "orthogonal", source_port = "out", target_port = "in")
    ),
    Edge(
      id = "c",
      source = "collect",
      target = "check",
      label = "prepared input",
      EdgeParams = EdgeParams(routing = "orthogonal", source_port = "out", target_port = "in")
    ),
    Edge(
      id = "d",
      source = "check",
      target = "decision",
      EdgeParams = EdgeParams(routing = "orthogonal", source_port = "out", target_port = "in")
    ),
    Edge(
      id = "yes",
      source = "decision",
      target = "publish",
      label = "yes",
      EdgeParams = EdgeParams(routing = "orthogonal", source_port = "out", target_port = "in")
    ),
    Edge(
      id = "no",
      source = "decision",
      target = "revise",
      label = "no",
      EdgeParams = EdgeParams(routing = "orthogonal", source_port = "out", target_port = "in")
    ),
    Edge(
      id = "again",
      source = "revise",
      target = "check",
      label = "explicit review cycle",
      EdgeParams = EdgeParams(routing = "orthogonal", source_port = "out", target_port = "in")
    ),
    Edge(
      id = "finish",
      source = "publish",
      target = "end",
      EdgeParams = EdgeParams(routing = "orthogonal", source_port = "out", target_port = "in")
    )
  ),
  id = "process-60",
  title = "Review and publication process",
  LayoutParams = LayoutParams(algorithm = "elk-layered", direction = "TB", gap = 48, rank_gap = 100),
  EditorParams = EditorParams(inspector = FALSE, height = 900),
  metadata = list("scope" = "Illustrative supplied technical structure, not analytical findings or executable workflow", "precision" = "Exact supplied values and identities; no inferred relationships")
)

args <- commandArgs(TRUE)
output <- if(length(args))args[[1]] else "."
dir.create(output,recursive=TRUE,showWarnings=FALSE)
diagram <- Arrange(diagram)
print(Inspect(diagram)$nodes)
Save(diagram,file.path(output,"process.json"))
Export(diagram,file.path(output,"process.html"),mode="reader")
Export(diagram,file.path(output,"process-author.html"))
Export(diagram,file.path(output,"process.pptx"))
Export(diagram,file.path(output,"process.drawio"))
Export(diagram,file.path(output,"process.mmd"))
Export(diagram,file.path(output,"process.dot"))
