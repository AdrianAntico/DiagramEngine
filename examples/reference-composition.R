library(DiagramEngine)

build <- function(name, scene) {
  nodes <- lapply(scene$nodes, function(row) {
    Node(row$id, row$label,
         NodeParams = do.call(NodeParams, row$geometry),
         NodeStyleParams = do.call(NodeStyleParams, row$style))
  })
  edges <- lapply(scene$edges, function(row) {
    Edge(row$id, row$source, row$target,
         EdgeParams = do.call(EdgeParams, row$geometry),
         EdgeStyleParams = do.call(EdgeStyleParams, row$style))
  })
  builders <- list(blocks=IsometricBlock,bundles=SignalBundle,radial=RadialInstrument)
  if (name %in% c("neon","isometric")) {
    hardware <- projected_hardware(scene$components$blocks,branches=name=="neon")
    scene$components$blocks <- hardware$decks
    nodes <- c(nodes,hardware$projection$nodes); edges <- c(edges,hardware$projection$edges)
    if (name == "isometric") {
      control <- projected_equipment()
      nodes <- c(nodes,control$nodes); edges <- c(edges,control$edges)
    }
  }
  for(kind in names(scene$components))for(params in scene$components[[kind]]){
    part <- do.call(builders[[kind]],params)
    nodes <- c(nodes,part$nodes); edges <- c(edges,part$edges)
  }
  Diagram(nodes, edges, id = name, title = scene$title,
          ThemeParams = ThemeParams(mode = scene$mode, font_family = "Bahnschrift,Arial,sans-serif"),
          EditorParams = EditorParams(height = 740, grid_visible = FALSE, minimap = FALSE))
}

args <- commandArgs(TRUE)
out <- if (length(args)) args[[1]] else "reference-composition"
source_arg <- grep("^--file=", commandArgs(), value = TRUE)
fixture <- file.path(dirname(sub("^--file=", "", source_arg[[1]])), "reference-composition.json")
source(file.path(dirname(fixture), "projected-equipment.R"), local = TRUE)
scenes <- jsonlite::fromJSON(fixture, simplifyVector = FALSE)
dir.create(out, recursive = TRUE, showWarnings = FALSE)
for (name in names(scenes)) {
  diagram <- build(name, scenes[[name]])
  native <- file.path(out, paste0(name, ".diagram.json"))
  Save(diagram, native)
  reopened <- Open(native)
  stopifnot(isTRUE(all.equal(reopened, diagram, tolerance = 0)))
  writeLines(Code(reopened, language = "r"), file.path(out, paste0(name, ".R")), useBytes = TRUE)
  Export(reopened, file.path(out, paste0(name, ".html")))
  Export(reopened, file.path(out, paste0(name, ".pptx")))
  cat(name, length(diagram$nodes), length(diagram$edges), "\n")
}
