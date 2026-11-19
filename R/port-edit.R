RenamePort <- function(document, node_id, port_id, new_id, node = "node", timeout = 60) {
  document <- Open(document)
  if (!identical(document$format, "DiagramEngine"))
    .de_fail("Supply one native diagram to RenamePort")
  .de_id(node_id)
  Open(.de_kernel(list(operation = "renamePort", document = document, node_id = node_id,
                       port_id = port_id, new_id = new_id), node, timeout))
}
