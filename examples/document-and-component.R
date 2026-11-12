library(DiagramEngine)
args <- commandArgs(TRUE)
out <- if (length(args)) args[[1]] else "document-gallery"
dir.create(out, recursive = TRUE, showWarnings = FALSE)

book <- DiagramDocument(
  pages = list(Template("order-erd"), Template("purchase-approval")),
  title = "Order fulfillment design"
)
Save(book, file.path(out, "fulfillment.diagram.json"))
Export(book, file.path(out, "fulfillment.html"))
Export(book, file.path(out, "fulfillment.pptx"))

card <- Diagram(list(
  Node("card", "Release evidence",
       NodeParams = NodeParams(shape = "group", x = 32, y = 32, width = 475, height = 164),
       NodeStyleParams = NodeStyleParams(fill = "#eff5fb", border_color = "#637e9c")),
  Node("record", "Decision record",
       NodeParams = NodeParams(shape = "document", parent = "card", x = 24, y = 50, width = 195, height = 78)),
  Node("archive", "Evidence archive",
       NodeParams = NodeParams(shape = "database", parent = "card", x = 249, y = 50, width = 195, height = 78))
), title = "Release evidence card", id = "evidence-card")
component <- CopySection(card, "card", title = "Release evidence card")
Save(component, file.path(out, "evidence-card.diagram.json"))
board <- PasteSection(Diagram(list(), title = "Evidence components", id = "evidence-board"), component, x = 24, y = 32)
board <- PasteSection(board, component, x = 550, y = 32)
Save(board, file.path(out, "evidence-board.diagram.json"))
Export(board, file.path(out, "evidence-board.html"))
Export(board, file.path(out, "evidence-board.pptx"))
