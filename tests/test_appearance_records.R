library(DiagramEngine)
node <- Node("a","Start")
other <- Node("b","Finish")
doc <- Diagram(nodes=list(node,other),edges=list(Edge("ab","a","b")))
check <- function(theme, nodes, edges, pass) {
  preview <- doc
  preview$ThemeParams <- theme
  for (i in seq_along(nodes)) preview$nodes[[i]]$NodeStyleParams <- nodes[[i]]
  for (i in seq_along(edges)) preview$edges[[i]]$EdgeStyleParams <- edges[[i]]
  ok <- function(expr) !inherits(try(expr,silent=TRUE),"try-error")
  stopifnot(identical(ok(Open(preview)),pass),
            identical(ok(ValidateAppearance(theme,nodes,edges)),pass))
}
theme <- doc$ThemeParams
nodes <- lapply(doc$nodes,`[[`,"NodeStyleParams")
edges <- lapply(doc$edges,`[[`,"EdgeStyleParams")
check(theme,nodes,edges,TRUE)
invalid <- theme; invalid$background <- "red"; check(invalid,nodes,edges,FALSE)
invalid <- nodes; invalid[[2]]$font_size <- -1; check(theme,invalid,edges,FALSE)
invalid <- edges; invalid[[1]]$color <- "bad"; check(theme,nodes,invalid,FALSE)
invalid <- edges; invalid[[1]]$extra <- TRUE; check(theme,nodes,invalid,FALSE)
invalid <- nodes; invalid[[1]]$fill_stops <- list(list(1,"#ffffff"),list(0,"#ffffff"))
check(theme,invalid,edges,FALSE)
stopifnot(ValidateAppearance(ThemeParams(),list(NodeStyleParams()),list(EdgeStyleParams())))
stopifnot(!is.null(Discover("ValidateAppearance")$ValidateAppearance))
htmltools_loaded <- "htmltools" %in% loadedNamespaces()
parts <- AssetParts()
assets <- Assets()
view <- Render(doc,assets=FALSE,mode="reader")
stopifnot(identical(htmltools_loaded,"htmltools" %in% loadedNamespaces()),
          identical(as.character(assets),paste0("<style",parts$style_attr,">",parts$style,
            "</style><script",parts$script_attr,">",parts$script,"</script>")))
stopifnot(identical(assets,htmltools::HTML(as.character(assets))),
          identical(view,htmltools::HTML(as.character(view))),
          identical(as.character(htmltools::renderTags(htmltools::tagList(assets))$html),as.character(assets)))
