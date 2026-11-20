TypographyParams <- function(body_size=16, scale=1.2, font_family=NULL, heading_family=NULL,
                             annotation_family=NULL, body_weight=600L, heading_weight=700L) {
 structure(list(body_size=body_size, scale=scale, font_family=font_family, heading_family=heading_family,
                annotation_family=annotation_family, body_weight=body_weight, heading_weight=heading_weight),
           class=c("TypographyParams","list"))
}

DesignSpacingParams <- function(gap=NULL, rank_gap=NULL, padding=NULL, header=NULL) {
 structure(list(gap=gap, rank_gap=rank_gap, padding=padding, header=header),
           class=c("DesignSpacingParams","list"))
}

DesignParams <- function(theme=NULL, node_style=NULL, group_style=NULL, note_style=NULL,
                         technical_style=NULL, edge_style=NULL, section_style=NULL, reference_style=NULL,
                         typography=NULL, spacing=NULL) {
 structure(list(theme=theme, node_style=node_style, group_style=group_style, note_style=note_style,
                technical_style=technical_style, edge_style=edge_style, section_style=section_style,
                reference_style=reference_style, typography=typography, spacing=spacing),
           class=c("DesignParams","list"))
}

.de_design_typography <- function(profile) {
 if(is.null(profile))return(list())
 fields <- names(formals(TypographyParams))
 if(!inherits(profile,"TypographyParams")||!.de_fields(unclass(profile),fields))
  .de_fail("Use the named TypographyParams constructor")
 scale <- profile$scale
 if(!is.numeric(scale)||is.object(scale)||length(scale)!=1L||!is.finite(scale)||scale<1||scale>2)
  .de_fail("Typography scale must be between 1 and 2")
 .de_config(NodeStyleParams(font_size=profile$body_size),"NodeStyleParams")

 patch <- function(size,family,weight) {
  # Match Python's positive half-up rounding for the native style records.
  fields <- list(font_size=floor(size*100+0.5)/100,font_weight=weight)
  if(!is.null(family))fields$font_family <- family
  .de_config(do.call(NodeStyleParams,fields),"NodeStyleParams")
  fields
 }
 body <- profile$body_size
 heading <- body*scale
 heading_face <- if(is.null(profile$heading_family))profile$font_family else profile$heading_family
 annotation_face <- if(is.null(profile$annotation_family))profile$font_family else profile$annotation_family
 annotation <- patch(body/scale,annotation_face,profile$body_weight)
 caption <- annotation[names(annotation)!="font_weight"]
 .de_config(do.call(EdgeStyleParams,caption),"EdgeStyleParams")
 list(body=patch(body,profile$font_family,profile$body_weight),
      heading=patch(heading,heading_face,profile$heading_weight),
      outer=patch(heading*scale,heading_face,profile$heading_weight),
      annotation=annotation,caption=caption)
}

.de_design_spacing <- function(profile) {
 if(is.null(profile))return(list())
 fields <- names(formals(DesignSpacingParams))
 if(!inherits(profile,"DesignSpacingParams")||!.de_fields(unclass(profile),fields))
  .de_fail("Use the named DesignSpacingParams constructor")
 patch <- Filter(Negate(is.null),unclass(profile))
 .de_config(do.call(LayoutParams,patch),"LayoutParams")
 patch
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

.de_restyle_page <- function(page, styles, typography, spacing, preserve_nodes, preserve_edges) {
 kept_nodes <- .de_design_preserved(preserve_nodes,page$nodes,"node")
 kept_edges <- .de_design_preserved(preserve_edges,page$edges,"connection")
 if(!is.null(styles$theme))page$ThemeParams <- styles$theme
 page$LayoutParams[names(spacing)] <- spacing
 page$nodes <- lapply(seq_along(page$nodes),function(i) {
  node <- page$nodes[[i]]
  if(kept_nodes[[i]])return(node)
  special <- node$metadata$publicationRole
  if(identical(special,"editorial-heading")||identical(special,"editorial-context"))return(node)
  shape <- node$NodeParams$shape
  role <- if(shape %in% c("group","note"))shape else if(node$NodeContentParams$kind!="plain")"technical" else "node"
  override <- if(identical(special,"section"))styles$section_style else
    if(identical(special,"relationship-link"))styles$reference_style else NULL
  style <- if(is.null(override))styles[[paste0(role,"_style")]] else override
  if(!is.null(style))node$NodeStyleParams <- style
  if(length(typography)) {
   level <- if(identical(special,"section")||(role=="group"&&is.null(node$NodeParams$parent)))"outer" else
    if(identical(special,"relationship-link")||role=="note")"annotation" else
    if(role %in% c("group","technical"))"heading" else "body"
   patch <- typography[[level]]
   node$NodeStyleParams[names(patch)] <- patch
  }
  node
 })
 if(!is.null(styles$edge_style)||length(typography))page$edges <- lapply(seq_along(page$edges),function(i) {
  edge <- page$edges[[i]]
  if(!kept_edges[[i]]) {
   if(!is.null(styles$edge_style))edge$EdgeStyleParams <- styles$edge_style
   if(length(typography))edge$EdgeStyleParams[names(typography$caption)] <- typography$caption
  }
  edge
 })
 .de_validate(page)
}

Restyle <- function(document, design, preserve_nodes=list(), preserve_edges=list(), preserve_original=TRUE) {
 fields <- c(theme="ThemeParams",node_style="NodeStyleParams",group_style="NodeStyleParams",
             note_style="NodeStyleParams",technical_style="NodeStyleParams",edge_style="EdgeStyleParams",
             section_style="NodeStyleParams",reference_style="NodeStyleParams")
 if(!inherits(design,"DesignParams")||!.de_fields(unclass(design),c(names(fields),"typography","spacing")))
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
 typography <- .de_design_typography(design$typography)
 spacing <- .de_design_spacing(design$spacing)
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
   .de_restyle_page(page,styles,typography,spacing,list(),list())
  })
  return(result)
 }
 .de_restyle_page(result,styles,typography,spacing,preserve_nodes,preserve_edges)
}
