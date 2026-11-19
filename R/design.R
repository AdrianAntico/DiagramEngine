DesignParams <- function(theme=NULL, node_style=NULL, group_style=NULL, note_style=NULL,
                         technical_style=NULL, edge_style=NULL, section_style=NULL, reference_style=NULL) {
 structure(list(theme=theme, node_style=node_style, group_style=group_style, note_style=note_style,
                technical_style=technical_style, edge_style=edge_style, section_style=section_style, reference_style=reference_style), class=c("DesignParams","list"))
}

.de_design_preserved <- function(values, items, kind) {
 if(!length(values))return(rep(FALSE,length(items)))
 keys <- vapply(values,function(value) {
  .de_id(value)
  .de_key(value)
 },character(1))
 if(anyDuplicated(keys)).de_fail(paste("Preserved",kind,"identities must be distinct"))
 item_keys <- vapply(items,function(item).de_key(item$id),character(1))
 if(!all(keys %in% item_keys)).de_fail(paste("Unknown preserved",kind,"identity"))
 item_keys %in% keys
}

.de_restyle_page <- function(page, styles, preserve_nodes, preserve_edges) {
 kept_nodes <- .de_design_preserved(preserve_nodes,page$nodes,"node")
 kept_edges <- .de_design_preserved(preserve_edges,page$edges,"connection")
 if(!is.null(styles$theme))page$ThemeParams <- styles$theme
 page$nodes <- lapply(seq_along(page$nodes),function(i) {
  node <- page$nodes[[i]]
  if(kept_nodes[[i]])return(node)
  shape <- node$NodeParams$shape
  role <- if(shape %in% c("group","note"))shape else if(node$NodeContentParams$kind!="plain")"technical" else "node"
  special <- node$metadata$publicationRole
  override <- if(identical(special,"section"))styles$section_style else
    if(identical(special,"relationship-link"))styles$reference_style else NULL
  style <- if(is.null(override))styles[[paste0(role,"_style")]] else override
  if(!is.null(style))node$NodeStyleParams <- style
  node
 })
 if(!is.null(styles$edge_style))page$edges <- lapply(seq_along(page$edges),function(i) {
  edge <- page$edges[[i]]
  if(!kept_edges[[i]])edge$EdgeStyleParams <- styles$edge_style
  edge
 })
 .de_validate(page)
}

Restyle <- function(document, design, preserve_nodes=list(), preserve_edges=list(), preserve_original=TRUE) {
 fields <- c(theme="ThemeParams",node_style="NodeStyleParams",group_style="NodeStyleParams",
             note_style="NodeStyleParams",technical_style="NodeStyleParams",edge_style="EdgeStyleParams",
             section_style="NodeStyleParams",reference_style="NodeStyleParams")
 if(!inherits(design,"DesignParams")||!.de_fields(unclass(design),names(fields)))
  .de_fail("Use the named DesignParams constructor")
 for(values in list(preserve_nodes,preserve_edges)) {
  if(!(is.list(values)||is.character(values)||is.numeric(values))||is.object(values)||!is.null(dim(values)))
   .de_fail("Preserved identities require lists or vectors")
 }
 styles <- lapply(names(fields),function(name) {
  value <- design[[name]]
  if(!is.null(value)).de_config(value,fields[[name]]) else NULL
 })
 names(styles) <- names(fields)
 if(!is.logical(preserve_original)||length(preserve_original)!=1L||is.na(preserve_original))
  .de_fail("preserve_original must be a boolean")
 result <- Open(document)
 if(identical(result$format,"DiagramEngineComposition"))
  .de_fail("Restyle the native diagrams within a composition separately")
 if(identical(result$format,"DiagramEngineDocument")) {
  if(length(preserve_nodes)||length(preserve_edges))
   .de_fail("Preserve page-local identities by restyling each page separately")
  index <- result$pages[[1]]$metadata$publicationIndex
  source <- if(is.list(index)&&isTRUE(index$version==1))index$source else NULL
  result$pages <- lapply(result$pages,function(page) {
   if(preserve_original&&!is.null(source)&&identical(.de_key(page$id),.de_key(source)))return(page)
   .de_restyle_page(page,styles,list(),list())
  })
  return(result)
 }
 .de_restyle_page(result,styles,preserve_nodes,preserve_edges)
}
