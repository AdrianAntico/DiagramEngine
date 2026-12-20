#' Place an owner-rendered analytical artifact against a diagram node
#' @export
ComponentParams <- function(id, node, kind, source, title, height=300L,
                            table_id="te-grid", key_column=NULL, series=0L, filter_on_selection=FALSE) {
 list(id=id, node=node, kind=kind, source=source, title=title, height=height,
      table_id=table_id, key_column=key_column, series=series, filter_on_selection=filter_on_selection)
}

#' @rdname ComponentParams
#' @export
SelectionBinding <- function(key, node) {
 if(length(key)!=length(node)) .de_fail("SelectionBinding needs one node per key")
 if(length(key)==1L) return(list(key=key,node=node))
 unname(Map(function(k,n) list(key=k,node=n),key,node))
}

#' @rdname ComponentParams
#' @export
CompositionParams <- function(min_width=980L, initial_selection=NULL) {
 list(min_width=min_width, initial_selection=initial_selection)
}

.de_component_record <- function(value, fields, label) {
 if (!is.list(value) || length(value)!=length(fields) || !setequal(names(value), fields))
  .de_fail(paste("Invalid", label))
 value[fields]
}

.de_composition_text <- function(value, label) {
 if (!is.character(value) || length(value)!=1L || is.na(value) || !nzchar(trimws(value)))
  .de_fail(paste(label, "must be a nonempty string"))
}

.de_composition_integer <- function(value, minimum, maximum, label) {
 if (!is.numeric(value) || length(value)!=1L || !is.finite(value) ||
     value!=trunc(value) || value<minimum || value>maximum)
  .de_fail(sprintf("%s must be an integer from %d to %d", label, minimum, maximum))
 as.integer(value)
}

#' Compose a single diagram with native analytical artifacts
#' @rdname ComponentParams
#' @export
Composition <- function(diagram, components, bindings=list(), CompositionParams=NULL) {
 if(identical(names(bindings), c("key","node"))) bindings <- list(bindings)
 .de_compose(diagram, components, bindings, CompositionParams)
}

.de_compose <- function(diagram, components, bindings, options) {
 document <- Open(diagram)
 if (!identical(document$format,"DiagramEngine")) .de_fail("Composition requires one diagram")
 node_ids <- vapply(document$nodes, function(node) .de_key(node$id), character(1))
 if (is.null(options)) options <- CompositionParams()
 options <- .de_component_record(options, names(CompositionParams()), "CompositionParams")
 options$min_width <- .de_composition_integer(options$min_width, 320L, 4096L, "min_width")
 if (!is.list(components) || !is.null(names(components)) || !length(components))
  .de_fail("Composition requires at least one ComponentParams")
 if (!is.list(bindings) || !is.null(names(bindings)))
  .de_fail("bindings must be a list of SelectionBinding values")
 owners <- c(plot="PlotEngine", table="TableEngine", text="TextEngine")
 component_ids <- anchors <- character()
 fields <- names(ComponentParams("", "", "", "", ""))
 panels <- lapply(components, function(value) {
  supplied_owner <- "owner" %in% names(value)
  owner <- value$owner
  if (supplied_owner) {
   if (!is.character(owner) || length(owner)!=1L || is.na(owner))
    .de_fail("Component owner does not match its kind")
   value$owner <- NULL
  }
  panel <- .de_component_record(value, fields, "ComponentParams")
  .de_id(panel$id)
  .de_id(panel$node)
  if (!is.character(panel$id) || panel$id %in% component_ids)
   .de_fail("Component IDs must be distinct strings")
  anchor <- .de_key(panel$node)
  if (!anchor %in% node_ids || anchor %in% anchors)
   .de_fail("Each component needs a distinct existing anchor node")
  if (!is.character(panel$kind) || length(panel$kind)!=1L || !panel$kind %in% names(owners))
   .de_fail("Component kind must be plot, table or text")
  if (supplied_owner && !identical(owner, owners[[panel$kind]]))
   .de_fail("Component owner does not match its kind")
  .de_composition_text(panel$source, "Component source")
  if (!grepl("^(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+[.]html\\z", panel$source, perl=TRUE))
   .de_fail("Component source must be a relative .html artifact path")
  .de_composition_text(panel$title, "Component title")
  panel$height <- .de_composition_integer(panel$height, 100L, 1600L, "Component height")
  panel$series <- .de_composition_integer(panel$series, 0L, 255L, "Plot series")
  .de_composition_text(panel$table_id, "TableEngine grid ID")
  if (!grepl("^[A-Za-z][A-Za-z0-9_-]{0,63}\\z", panel$table_id, perl=TRUE))
   .de_fail("Invalid TableEngine grid ID")
  if (!is.null(panel$key_column)) {
   if (panel$kind!="table") .de_fail("key_column applies only to a table")
   .de_composition_text(panel$key_column, "Table key column")
  }
  if (!is.logical(panel$filter_on_selection) || length(panel$filter_on_selection)!=1L ||
      is.na(panel$filter_on_selection) || (panel$filter_on_selection && is.null(panel$key_column)))
   .de_fail("filter_on_selection requires a linked table key column")
  if ((panel$kind!="plot" && panel$series!=0L) ||
      (panel$kind!="table" && panel$table_id!="te-grid"))
   .de_fail("Component-specific options do not match the component kind")
  component_ids <<- c(component_ids, panel$id)
  anchors <<- c(anchors, anchor)
  panel$owner <- owners[[panel$kind]]
  panel
 })
 keys <- linked_nodes <- character()
 links <- lapply(bindings, function(value) {
  binding <- .de_component_record(value, c("key","node"), "SelectionBinding")
  .de_composition_text(binding$key, "Selection key")
  .de_id(binding$node)
  node <- .de_key(binding$node)
  if (binding$key %in% keys || node %in% linked_nodes || node %in% anchors || !node %in% node_ids)
   .de_fail("Selection bindings require distinct keys and distinct existing non-panel nodes")
  keys <<- c(keys, binding$key)
  linked_nodes <<- c(linked_nodes, node)
  binding
 })
 if (!is.null(options$initial_selection)) {
  .de_composition_text(options$initial_selection, "Initial selection")
  if (!options$initial_selection %in% keys) .de_fail("Initial selection is not a declared key")
 }
 list(format="DiagramEngineComposition", version=1L, diagram=document,
      components=panels, bindings=links, options=options)
}

.de_open_composition <- function(value) {
 .de_component_record(value, c("format","version","diagram","components","bindings","options"),
                      "analytical composition")
 if (length(value$version)!=1L || !is.numeric(value$version) || is.na(value$version) ||
     value$version!=1 || !is.list(value$components) ||
     !all(vapply(value$components, function(panel) "owner" %in% names(panel), logical(1))))
  .de_fail("Unsupported analytical composition")
 .de_compose(value$diagram, value$components, value$bindings, value$options)
}

#' @rdname ComponentParams
#' @export
UpdateComponent <- function(composition, id, source=NULL, title=NULL, height=NULL) {
 result <- Open(composition)
 if (!identical(result$format,"DiagramEngineComposition"))
  .de_fail("UpdateComponent requires an analytical composition")
 .de_composition_text(id, "Component ID")
 index <- match(id, vapply(result$components, function(panel) panel$id, character(1)))
 if (is.na(index)) .de_fail("Unknown component ID")
 changes <- Filter(Negate(is.null), list(source=source, title=title, height=height))
 result$components[[index]][names(changes)] <- changes
 Open(result)
}

.de_render_composition <- function(value, assets, mode) {
 file <- system.file("assets", "composition.html", package="DiagramEngine", mustWork=TRUE)
 template <- paste(readLines(file, encoding="UTF-8", warn=FALSE), collapse="\n")
 payload <- value[c("components","bindings","options")]
 linked <- vapply(value$bindings, function(binding) .de_key(binding$node), character(1))
 payload$labels <- lapply(Filter(function(node) .de_key(node$id) %in% linked, value$diagram$nodes),
                          function(node) node[c("id","label")])
 manifest <- .de_json(payload)
 manifest <- gsub("<", paste0(intToUtf8(92),"u003c"), manifest, fixed=TRUE)
 # Split the trusted template first, so marker-like user text cannot be substituted.
 before <- strsplit(template,"<!-- DIAGRAM -->",fixed=TRUE)[[1]]
 after <- strsplit(before[[2]],"<!-- MANIFEST -->",fixed=TRUE)[[1]]
 htmltools::HTML(paste0(before[[1]], .de_render_native(value$diagram,assets,mode),
                       after[[1]], manifest, after[[2]]))
}
