.de_fail <- function(message) stop(paste0("DIAGRAMENGINE: ",message),call.=FALSE)
.de_schema <- local({value <- NULL;function(){if(is.null(value))value <<- jsonlite::fromJSON(system.file("assets/schema.json",package="DiagramEngine",mustWork=TRUE),simplifyVector=FALSE);value}})
.de_detach <- function(x)unserialize(serialize(x,NULL,version=3))
.de_map <- function(x=NULL) {if(is.null(x)||!length(x))structure(list(),names=character()) else x}
.de_key <- function(x) {if(is.character(x))paste0("s:",x) else paste0("n:",format(x,scientific=FALSE,trim=TRUE,digits=22))}
.de_id <- function(x) {if(is.object(x)).de_fail("Use plain string or safe integer identities");if(length(x)==1L&&!is.na(x)&&((is.character(x)&&grepl("^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}\\z",x,perl=TRUE))||(is.numeric(x)&&is.finite(x)&&abs(x)<=9007199254740991&&x==trunc(x))))return(invisible(TRUE));.de_fail("Identity must be an ASCII identifier or safe integer; strings and numbers stay distinct")}
.de_data <- function(x,depth=0L) {
 if(depth>30L).de_fail("Metadata nesting exceeds 30")
 if(is.object(x)).de_fail("Use plain finite JSON values; convert classed R objects to supplied strings")
 if(is.null(x))return(invisible(TRUE))
 if(is.list(x)){
  n <- names(x)
  if(!is.null(n)&&anyDuplicated(n)).de_fail("Duplicate JSON key")
  next_depth <- depth+1L
  for(v in x).de_data(v,next_depth)
  return(invisible(TRUE))
 }
 if((is.character(x)||is.logical(x))&&length(x)==1L){if(anyNA(x)).de_fail("Missing values require explicit NULL");return(invisible(TRUE))}
 if(length(x)==1L&&is.numeric(x)&&is.finite(x))return(invisible(TRUE))
 .de_fail("Use finite JSON metadata; preserve precise values as supplied strings")
}
# Canonical vector commands contain numeric unit-box coordinates only.
.de_vector <- function(value){
 if(!is.character(value)||length(value)!=1L||is.na(value)||nchar(value)>24000L)return(FALSE)
 if(!nzchar(value))return(TRUE)
 words <- strsplit(trimws(value),"[[:space:]]+")[[1]]; i <- 1L; current <- drawn <- FALSE
 while(i<=length(words)){
  op <- words[[i]]; i <- i+1L
  if(op=="Z"){
   if(!current||!drawn)return(FALSE)
   current <- FALSE
   next
  }
  size <- switch(op,M=2L,L=2L,C=6L,0L)
  if(!size||(op!="M"&&!current)||(op=="M"&&current&&!drawn)||i+size-1L>length(words))return(FALSE)
  args <- words[seq.int(i,length.out=size)]
  if(!all(grepl("^(?:[0-9]+(?:[.][0-9]+)?|[.][0-9]+)(?:[eE][+-]?[0-9]+)?$",args,perl=TRUE)))return(FALSE)
  x <- as.numeric(args)
  if(any(x<0|x>1))return(FALSE)
  i <- i+size; current <- TRUE; drawn <- op!="M"
 }
 length(words)>0L&&any(nzchar(words))&&(!current||drawn)
}
.de_stops <- function(value){
 if(!is.list(value)||!is.null(names(value)))return(FALSE)
 n <- length(value)
 if(!n)return(TRUE)
 number <- function(x)is.numeric(x)&&length(x)==1L&&is.finite(x)&&x>=0&&x<=1
 if(n<2L||n>12L||!all(vapply(value,function(row)
  is.list(row)&&is.null(names(row))&&length(row)==3L&&number(row[[1]])&&number(row[[3]])&&
  is.character(row[[2]])&&length(row[[2]])==1L&&!is.na(row[[2]])&&grepl("^#[0-9a-fA-F]{6}$",row[[2]]),logical(1))))return(FALSE)
 at <- vapply(value,function(row)row[[1]],numeric(1))
 at[1]==0&&at[n]==1&&all(diff(at)>0)
}
.de_scalar <- function(v,s) {
 if(is.null(v)&&isTRUE(s$nullable))return(invisible(TRUE))
 if(s$type=="id")return(.de_id(v))
 scalar <- !is.object(v)&&length(v)==1L&&!is.na(v)&&!is.list(v);ok <- FALSE
 if(s$type %in% c("string","port"))ok <- scalar&&is.character(v)&&(s$type!="port"||grepl("^[A-Za-z0-9][A-Za-z0-9_-]{0,63}\\z",v,perl=TRUE))
 if(s$type=="boolean")ok <- scalar&&is.logical(v)
 if(s$type %in% c("number","integer"))ok <- scalar&&is.numeric(v)&&is.finite(v)&&v>=(if(is.null(s$min))-9007199254740991 else s$min)&&v<=(if(is.null(s$max))9007199254740991 else s$max)&&(s$type!="integer"||v==trunc(v))
 if(s$type=="vector")ok <- .de_vector(v)
 if(s$type=="stops")ok <- .de_stops(v)
 if(s$type=="points")ok <- is.list(v)&&!is.object(v)&&is.null(names(v))&&length(v)<=s$max_items&&all(vapply(v,function(pair) is.list(pair)&&!is.object(pair)&&is.null(names(pair))&&length(pair)==2L&&all(vapply(pair,function(x) is.numeric(x)&&!is.object(x)&&length(x)==1L&&is.finite(x)&&x>=(if(is.null(s$min_coordinate))-s$coordinate_limit else s$min_coordinate)&&x<=s$coordinate_limit,logical(1))),logical(1)))
 if(s$type=="color")ok <- scalar&&is.character(v)&&grepl("^#[0-9a-fA-F]{6}\\z",v,perl=TRUE)
 if(s$type=="font")ok <- scalar&&is.character(v)&&grepl("^[A-Za-z0-9 ,_'-]{1,120}\\z",v,perl=TRUE)
 if(s$type=="image")ok <- scalar&&is.character(v)&&(!nzchar(v)||grepl('^(https://[^[:space:]<>"[:cntrl:]]+|data:image/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2})\\z',v,perl=TRUE))
 if(!isTRUE(ok)||(!is.null(s$choices)&&!v %in% unlist(s$choices))).de_fail(paste("Invalid",s$type,"value"))
 invisible(TRUE)
}
.de_fields <- function(x, expected) {
 if(!is.list(x))return(FALSE)
 n <- names(x)
 identical(n,expected)||(length(n)==length(expected)&&!anyDuplicated(n)&&all(n %in% expected))
}
.de_record_cache <- new.env(parent=emptyenv())
.de_record <- function(value,name) {
 if(!is.null(value)&&identical(value,.de_record_cache[[name]]))return(value)
 spec <- .de_schema()$params[[name]]
 if(!.de_fields(value,names(spec))).de_fail(paste("Use complete",name,"configuration"))
 for(k in names(spec)).de_scalar(value[[k]],spec[[k]])
 .de_record_cache[[name]] <- value
 value
}
.de_config <- function(value,name){
 if(!inherits(value,name)).de_fail(paste("Use named",name,"constructor"))
 record <- unclass(value)
 point <- switch(name,EdgeParams="waypoints",NodeParams="vertices",NodeStyleParams="fill_stops",NULL)
 if(!is.null(point)&&is.list(record[[point]])&&is.null(names(record[[point]]))){
  record[[point]] <- lapply(record[[point]],function(pair){
   if(is.numeric(pair)&&!is.object(pair)&&is.null(dim(pair))&&is.null(names(pair)))as.list(pair) else pair
  })
 }
 .de_record(record,name)
}
.de_content_header <- function(content,label){tag <- if(nzchar(content$stereotype))content$stereotype else if(content$kind=="uml-component")"component" else "";paste0(if(nzchar(tag))paste0(intToUtf8(171),tag,intToUtf8(187),"\n") else "",label)}
.de_validate_port_connections <- function(d,index){
 if(!any(vapply(d$nodes,function(n)any(vapply(n$ports,function(p)nzchar(p$value_type)||!is.null(p$max_connections),logical(1))),logical(1))))return(invisible(NULL))
 ports <- new.env(hash=TRUE,parent=emptyenv());counts <- new.env(hash=TRUE,parent=emptyenv())
 for(n in d$nodes)for(p in n$ports)ports[[paste0(.de_key(n$id),"/",p$id)]] <- p
 for(edge in d$edges){chosen <- list(NULL,NULL);touched <- character();i <- 0L
  for(role in c("source","target")){i <- i+1L;name <- edge$EdgeParams[[paste0(role,"_port")]];if(!is.null(name)){key <- paste0(.de_key(edge[[role]]),"/",name);p <- ports[[key]];chosen[i] <- list(p);touched <- unique(c(touched,key))}}
  if(!is.null(chosen[[1]])&&!is.null(chosen[[2]])&&nzchar(chosen[[1]]$value_type)&&nzchar(chosen[[2]]$value_type)&&!identical(chosen[[1]]$value_type,chosen[[2]]$value_type)).de_fail("Declared port value types must match")
  for(key in touched){value <- counts[[key]];if(is.null(value))value <- 0L;value <- value+1L;counts[[key]] <- value;if(!is.null(ports[[key]]$max_connections)&&value>ports[[key]]$max_connections).de_fail(paste0("Port capacity exceeded: ",ports[[key]]$id))}
 };invisible(NULL)
}
.de_bpmn_metadata <- function(metadata,config,kind){
 if(is.null(config))return(metadata)
 values <- Filter(Negate(is.null),.de_config(config,"BpmnParams"))
 allowed <- if(kind=="node")c("role","gateway_direction","default_flow","documentation","duration") else c("condition","documentation")
 if(!length(values)||any(!names(values) %in% allowed)).de_fail(paste("Supply applicable BPMN properties for the",kind))
 if(!is.null(values$duration)&&(trimws(values$duration)!=values$duration||!grepl(.de_schema()$params$BpmnParams$duration$pattern,values$duration,perl=TRUE)))
  .de_fail("BPMN timer requires a positive literal day/time duration")
 metadata <- .de_map(metadata)
 bpmn <- .de_map(metadata$bpmn)
 keys <- c(role="type",gateway_direction="gatewayDirection",default_flow="defaultFlow",duration="timerDuration")
 for(name in names(values))bpmn[[if(name %in% names(keys))keys[[name]] else name]] <- values[[name]]
 metadata$bpmn <- bpmn
 metadata
}
Node <- function(id,label="",NodeParams=NULL,NodeStyleParams=NULL,ImageParams=NULL,NodeContentParams=NULL,ports=list(),metadata=NULL,BpmnParams=NULL) {
 .de_id(id)
 metadata <- .de_bpmn_metadata(metadata,BpmnParams,"node")
 if(!is.character(label)||length(label)!=1L||is.na(label)||is.object(label)).de_fail("Node label must be text. Supply a single string such as Review")
 if(is.null(NodeParams)&&!is.null(NodeContentParams)){
  content <- .de_config(NodeContentParams,"NodeContentParams");kind <- content$kind
  if(kind!="plain"){
   shape <- if(kind %in% c("bpmn-start","bpmn-end","bpmn-timer-catch"))"ellipse" else if(kind %in% c("bpmn-gateway","bpmn-parallel-gateway","bpmn-inclusive-gateway"))"diamond" else if(kind %in% c("uml-class","uml-component","erd-entity"))"rectangle" else "roundrect"
   style <- .de_config(if(is.null(NodeStyleParams))DiagramEngine::NodeStyleParams() else NodeStyleParams,"NodeStyleParams");size <- style$font_size
   texts <- list(header=.de_content_header(content,label));for(k in c("details","footer"))if(nzchar(content[[k]]))texts[[k]] <- content[[k]]
   longest <- max(nchar(unlist(lapply(texts,function(x)strsplit(paste0(x,"\n"),"\n",fixed=TRUE)[[1]])),type="chars"));width <- if(shape=="ellipse")90 else ceiling(min(280,max(180,longest*size*.6+24)));if(shape=="diamond")width <- ceiling(max(100,min(180,longest*size*.6/.7+32)))
   height <- sum(vapply(names(texts),function(role){lines <- strsplit(paste0(texts[[role]],"\n"),"\n",fixed=TRUE)[[1]];max(if(role=="header")40 else 0,sum(pmax(1,ceiling(nchar(lines,type="chars")*size*.65/(width-24))))*size*1.4+16)},numeric(1)))
   NodeParams <- DiagramEngine::NodeParams(shape=shape,width=width,height=if(shape=="ellipse")90 else if(shape=="diamond")width else max(100,ceiling(height)))
  }
 }
 .de_detach(list(id=id,label=label,NodeParams=.de_config(if(is.null(NodeParams))DiagramEngine::NodeParams() else NodeParams,"NodeParams"),NodeStyleParams=.de_config(if(is.null(NodeStyleParams))DiagramEngine::NodeStyleParams() else NodeStyleParams,"NodeStyleParams"),ImageParams=.de_config(if(is.null(ImageParams))DiagramEngine::ImageParams() else ImageParams,"ImageParams"),NodeContentParams=.de_config(if(is.null(NodeContentParams))DiagramEngine::NodeContentParams() else NodeContentParams,"NodeContentParams"),ports=.de_port_configs(ports),metadata=.de_map(metadata)))
}
Edge <- function(id,source,target,label="",EdgeParams=NULL,EdgeStyleParams=NULL,metadata=NULL,BpmnParams=NULL) {
 metadata <- .de_bpmn_metadata(metadata,BpmnParams,"edge")
 for(x in list(id,source,target)).de_id(x)
 .de_detach(list(id=id,source=source,target=target,label=label,EdgeParams=.de_config(if(is.null(EdgeParams))DiagramEngine::EdgeParams() else EdgeParams,"EdgeParams"),EdgeStyleParams=.de_config(if(is.null(EdgeStyleParams))DiagramEngine::EdgeStyleParams() else EdgeStyleParams,"EdgeStyleParams"),metadata=.de_map(metadata)))
}
.de_port_configs <- function(ports) {
 if (!inherits(ports, "Port")) return(lapply(ports, function(p) .de_config(p, "Port")))
 n <- length(ports$id)
 if (!n) .de_fail("Port id must be nonempty. Omit ports for no attachments.")
 if (n == 1L && !is.list(ports$id)) return(list(.de_config(ports, "Port")))
 columns <- lapply(unclass(ports), function(value) {
   if (is.null(value)) return(rep(list(NULL), n))
   if (length(value) == 1L && !is.list(value)) return(rep(list(value), n))
   if (length(value) != n) .de_fail("Port fields need one value per id or a scalar")
   as.list(value)
 })
 lapply(seq_len(n), function(i) {
   record <- lapply(columns, "[[", i)
   .de_config(structure(record, class=c("Port","list")), "Port")
 })
}
.de_prepared_ports <- function(value){
 if(is.null(value))return(list());if(!is.list(value)).de_fail("Prepared ports must be a list of Port records")
 lapply(value,function(p){if(inherits(p,"Port"))return(p);if(!is.list(p)||is.null(names(p))||anyDuplicated(names(p))||!"id" %in% names(p)||length(setdiff(names(p),names(.de_schema()$params$Port)))).de_fail("Prepared ports require id and supported named Port fields");do.call(DiagramEngine::Port,p)})
}
.de_table <- function(values,kind) {
 if(is.null(values))return(list())
 if(inherits(values,"data.table")) {
   schema <- .de_schema()$params
   geometry <- intersect(names(values), names(schema$NodeParams))
   content <- intersect(names(values), names(schema$NodeContentParams))
   edge <- intersect(names(values), names(schema$EdgeParams))
   known <- c("id","label","metadata",if(kind=="node")c(geometry,content,"ports") else c("source","target",edge))
   extra <- setdiff(names(values),known)
   return(lapply(seq_len(nrow(values)),function(i){
     row <- lapply(values,function(column)column[[i]])
     meta <- row[extra]
     if(!is.null(row[["metadata"]])) {
       m <- .de_map(row[["metadata"]])
       if(!is.list(m)||is.null(names(m))).de_fail("Prepared metadata column must contain named objects or NULL")
       if(length(intersect(extra,names(m)))).de_fail("Metadata keys conflict with supplied extra columns")
       meta <- c(meta,m)
     }
     label <- if(is.null(row[["label"]])) "" else row[["label"]]
     if(kind=="node") Node(row[["id"]],label,
       NodeParams=if(length(geometry))do.call(NodeParams,row[geometry]) else NULL,
       NodeContentParams=if(length(content))do.call(NodeContentParams,row[content]) else NULL,
       ports=.de_prepared_ports(row[["ports"]]), metadata=.de_map(meta))
     else Edge(row[["id"]],row[["source"]],row[["target"]],label,
       EdgeParams=if(length(edge))do.call(EdgeParams,row[edge]) else NULL,metadata=.de_map(meta))
   }))
 }
 if(!is.list(values)).de_fail("Use typed elements or prepared data.table tables")
 values
}
.de_positions <- function(d,old=NULL) {
 key <- function(node) .de_key(node$id)
 positions <- if(length(old$nodes)) match(vapply(d$nodes,key,""),vapply(old$nodes,key,""),nomatch=0L)
 for(i in seq_along(d$nodes)) {
  g <- d$nodes[[i]]$NodeParams
  if(xor(is.null(g$x),is.null(g$y))).de_fail("Supply both x and y or omit both")
  if(is.null(g$x)) {
   previous <- if(length(positions) && positions[i]) old$nodes[positions[i]]
   g$x <- if(length(previous))previous[[1]]$NodeParams$x else ((i-1L)%%d$LayoutParams$columns)*220
   g$y <- if(length(previous))previous[[1]]$NodeParams$y else floor((i-1L)/d$LayoutParams$columns)*150
  }
  d$nodes[[i]]$NodeParams <- g
 }
 d
}
# One private, bounded exact-byte validation witness, not a caller certificate.
# A serialized snapshot also detects by-reference mutation (e.g. setattr); it
# never shares the caller list. Bytes include signed zero, types and attributes.
.de_checked <- local({
 previous <- NULL
 function(value,remember=FALSE){
  bytes <- serialize(value,NULL,version=3)
  if(remember){previous <<- bytes;return(unserialize(bytes))}
  if(!is.null(previous)&&identical(bytes,previous))unserialize(bytes) else NULL
 }
})
.de_validate <- function(d) {
 expected <- c("format","version","id","title","nodes","edges","metadata","ThemeParams","LayoutParams","EditorParams","InteractionParams","ViewportParams")
 .de_data(d)
 if(!.de_fields(d,expected)||!identical(d$format,"DiagramEngine")||!is.numeric(d$version)||length(d$version)!=1L||d$version!=6).de_fail("Invalid native diagram envelope")
 .de_id(d$id);if(!is.list(d$metadata)||is.null(names(d$metadata))).de_fail("Metadata is a named JSON object");if(!is.character(d$title)||length(d$title)!=1L).de_fail("Title must be text")
 for(name in c("ThemeParams","LayoutParams","EditorParams","InteractionParams","ViewportParams")) .de_record(d[[name]],name)
 if(d$InteractionParams$min_zoom>d$ViewportParams$zoom||d$InteractionParams$max_zoom<d$ViewportParams$zoom).de_fail("Viewport zoom outside interaction range")
 limits <- .de_schema()$limits
 if(!is.list(d$nodes)||!is.list(d$edges)||length(d$nodes)>limits$nodes||length(d$edges)>limits$edges)
  .de_fail(sprintf("Diagram supports up to %d nodes and %d edges",limits$nodes,limits$edges))
 d$nodes <- lapply(d$nodes,function(n){
  if(is.list(n$NodeParams)&&!"vertices" %in% names(n$NodeParams))n$NodeParams$vertices <- list()
  if(is.list(n$NodeParams))for(field in c("sector_start","sector_sweep","sector_inner","path","clip_path"))
   if(!field %in% names(n$NodeParams))n$NodeParams[field] <- list(.de_schema()$params$NodeParams[[field]]$default)
  n
 })
 for(collection in c("nodes","edges")){
  name <- if(collection=="nodes")"NodeStyleParams" else "EdgeStyleParams"
  keys <- if(collection=="nodes")c("fill_end","fill_middle","fill_middle_position","fill_angle","fill_opacity","fill_end_opacity","glow_color","glow_radius","fill_kind","fill_stops","pattern_path","pattern_size","pattern_color","pattern_opacity","mask_path","halo_color","halo_radius","shadow_x","shadow_y","shadow_radius","shadow_color","stroke_end","label_angle") else c("glow_color","glow_radius","halo_color","halo_radius","stroke_end","label_color")
  specs <- .de_schema()$params[[name]]
  d[[collection]] <- lapply(d[[collection]],function(item){
   record <- item[[name]]
   if(is.list(record))for(field in setdiff(keys,names(record)))record[field] <- list(specs[[field]]$default)
   if(is.list(record)&&setequal(names(record),names(specs)))record <- record[names(specs)]
   if(is.list(record))item[[name]] <- record
   item
  })
 }
 node_fields <- c("id","label","NodeParams","NodeStyleParams","ImageParams","NodeContentParams","ports","metadata")
 edge_fields <- c("id","source","target","label","EdgeParams","EdgeStyleParams","metadata")
 index <- new.env(hash=TRUE,parent=emptyenv())
 for(n in d$nodes) {
  if(!.de_fields(n,node_fields)).de_fail("Invalid native node")
  .de_id(n$id);key <- .de_key(n$id);if(!is.null(index[[key]])).de_fail(sprintf("Duplicate node identity %s. Give each node a unique id.",as.character(n$id)))
  index[[key]] <- n
  if(!is.character(n$label)||length(n$label)!=1L||!is.list(n$ports)||(!is.list(n$metadata)||is.null(names(n$metadata)))).de_fail("Invalid node label/ports/metadata")
  for(name in c("NodeParams","NodeStyleParams","ImageParams","NodeContentParams")) .de_record(n[[name]],name)
  .de_semantic_node(n)
  if(is.null(n$NodeParams$x)||is.null(n$NodeParams$y)).de_fail("Persisted coordinates must be resolved")
  seen <- character();for(p in n$ports){.de_record(p,"Port");if(p$id %in% seen).de_fail("Duplicate port identity");seen <- c(seen,p$id)}
 }
 for(n in d$nodes) {
  seen <- .de_key(n$id);parent <- n$NodeParams$parent
  while(!is.null(parent)) {
   key <- .de_key(parent);if(is.null(index[[key]])||index[[key]]$NodeParams$shape!="group").de_fail("Parent must identify a group")
   if(key %in% seen).de_fail("Container cycle")
   seen <- c(seen,key);parent <- index[[key]]$NodeParams$parent
  }
 }
 seen <- new.env(hash=TRUE,parent=emptyenv())
 for(edge in d$edges) {
  if(!.de_fields(edge,edge_fields)).de_fail("Invalid native edge")
  .de_id(edge$id)
  key <- .de_key(edge$id);if(exists(key,envir=seen,inherits=FALSE)).de_fail(sprintf("Duplicate edge identity %s. Give each edge a unique id.",as.character(edge$id)));seen[[key]] <- TRUE
  if(!is.character(edge$label)||length(edge$label)!=1L||(!is.list(edge$metadata)||is.null(names(edge$metadata)))).de_fail("Invalid edge label/metadata")
  for(name in c("EdgeParams","EdgeStyleParams")) .de_record(edge[[name]],name)
  for(role in c("source","target")) {
   endpoint <- edge[[role]]
   if(length(endpoint)!=1L||!is.character(endpoint)) .de_id(endpoint)
   node <- index[[.de_key(endpoint)]]
   if(is.null(node)) {
    .de_id(endpoint)
    identity_text <- function(id) if(is.character(id)) encodeString(id, quote='"') else format(id, scientific=FALSE, trim=TRUE, digits=22)
    .de_fail(sprintf("Dangling edge endpoint: edge %s %s %s does not identify a node. Add that node or use an existing id with the same type.",identity_text(edge$id),role,identity_text(edge[[role]])))
   }
   port <- edge$EdgeParams[[paste0(role,"_port")]]
   if(!is.null(port)) {p <- Filter(function(p)identical(p$id,port),node$ports);if(!length(p)||p[[1]]$direction==if(role=="source")"input" else "output").de_fail("Unknown or incompatible endpoint port")}
  }
 }
 .de_validate_port_connections(d,index)
 .de_semantic_edges(d)
 .de_checked(d,remember=TRUE)
}
Diagram <- function(nodes=list(),edges=list(),id=NULL,title="Untitled diagram",ThemeParams=NULL,LayoutParams=NULL,EditorParams=NULL,InteractionParams=NULL,ViewportParams=NULL,metadata=NULL) {
 if(is.null(id))id <- basename(tempfile("diagram-"))
 d <- list(format="DiagramEngine",version=6L,id=id,title=title,nodes=.de_table(nodes,"node"),edges=.de_table(edges,"edge"),metadata=.de_map(metadata))
 values <- list(ThemeParams=ThemeParams,LayoutParams=LayoutParams,EditorParams=EditorParams,InteractionParams=InteractionParams,ViewportParams=ViewportParams)
 for(name in names(values))d[[name]] <- .de_config(if(is.null(values[[name]]))getExportedValue("DiagramEngine",name)() else values[[name]],name)
 .de_validate(.de_positions(d))
}
# Check complete native replacement records at the same JSON depth and with
# the same schema checks as Open(). This operation never accepts graph edits.
ValidateAppearance <- function(ThemeParams, node_styles=list(), edge_styles=list()) {
  if (inherits(ThemeParams,"ThemeParams")) ThemeParams <- .de_config(ThemeParams,"ThemeParams")
  .de_data(ThemeParams, 1L)
  .de_record(ThemeParams, "ThemeParams")
  check <- function(records, name) {
    if (!is.list(records) || is.object(records)) .de_fail("Supply a list of native style records")
    recent <- list()
    for (record in records) {
      if (inherits(record,name)) record <- .de_config(record,name)
      if (any(vapply(recent, identical, logical(1), y=record))) next
      .de_data(record, 3L)
      .de_record(record, name)
      recent <- c(list(record),head(recent,7L))
    }
  }
  check(node_styles, "NodeStyleParams")
  check(edge_styles, "EdgeStyleParams")
  invisible(TRUE)
}
Inspect <- function(document,target=NULL,kind="node") {
 d <- Open(document)
 if(identical(d$format,"DiagramEngineDocument")){
  if(!is.null(target)).de_fail("Inspect a node or edge on an individual document page")
  return(list(pages=lapply(d$pages,function(page)page$id),document=d))
 }
 if(is.null(target))return(list(id=d$id,nodes=lapply(d$nodes,function(n)n$id),edges=lapply(d$edges,function(n)n$id),document=d))
 if(!kind %in% c("node","edge")).de_fail("kind is node or edge")
 x <- Filter(function(n)identical(.de_key(n$id),.de_key(target)),d[[paste0(kind,"s")]])
 if(!length(x)).de_fail("Unknown target")
 x[[1]]
}
Update <- function(document,target=NULL,kind="node",label=NULL,title=NULL,source_id=NULL,target_id=NULL,NodeParams=NULL,NodeStyleParams=NULL,ImageParams=NULL,NodeContentParams=NULL,ports=NULL,EdgeParams=NULL,EdgeStyleParams=NULL,metadata=NULL,nodes=NULL,edges=NULL,remove_nodes=list(),remove_edges=list(),cascade=FALSE,ThemeParams=NULL,LayoutParams=NULL,EditorParams=NULL,InteractionParams=NULL,ViewportParams=NULL,BpmnParams=NULL) {
 d <- Open(document);before <- d
 if(identical(d$format,"DiagramEngineDocument")).de_fail("Update an individual document page")
 # An editor-only edit cannot change geometry, topology, or identifiers.
 # Open has already checked the document, including any caller-side mutations.
 if (identical(d$format, "DiagramEngine") && !is.null(EditorParams) &&
     length(match.call()) == 3L) {
  editor <- .de_config(EditorParams, "EditorParams")
  .de_data(editor, 1L)
  d$EditorParams <- editor
  return(.de_checked(d, remember=TRUE))
 }
 configs <- list(NodeParams=NodeParams,NodeStyleParams=NodeStyleParams,ImageParams=ImageParams,NodeContentParams=NodeContentParams,EdgeParams=EdgeParams,EdgeStyleParams=EdgeStyleParams)
 global <- list(ThemeParams=ThemeParams,LayoutParams=LayoutParams,EditorParams=EditorParams,InteractionParams=InteractionParams,ViewportParams=ViewportParams)
 if(!is.logical(cascade)||length(cascade)!=1L||is.na(cascade)).de_fail("cascade must be boolean")
 if(!is.null(target)) {
  if(!kind %in% c("node","edge")).de_fail("kind is node or edge")
  if(!is.null(title)||!is.null(nodes)||!is.null(edges)||length(remove_nodes)||length(remove_edges)||any(!vapply(global,is.null,logical(1)))).de_fail("Target edits cannot contain diagram operations")
  .de_id(target)
  collection <- paste0(kind,"s");text_id <- is.character(target)
  i <- which(vapply(d[[collection]],function(n)is.character(n$id)==text_id&&n$id==target,logical(1)))
  if(!length(i)).de_fail("Unknown target")
  item <- d[[collection]][[i]];allowed <- if(kind=="node")c("NodeParams","NodeStyleParams","ImageParams","NodeContentParams") else c("EdgeParams","EdgeStyleParams")
  for(name in names(configs))if(!is.null(configs[[name]])){if(!name %in% allowed).de_fail(paste(name,"incompatible with",kind));item[[name]] <- .de_config(configs[[name]],name)}
  if(!is.null(ports)){if(kind!="node").de_fail("Only nodes own ports");item$ports <- .de_port_configs(ports)}
  if(!is.null(source_id)||!is.null(target_id)){if(kind!="edge").de_fail("Endpoints belong to edges");if(!is.null(source_id))item$source <- source_id;if(!is.null(target_id))item$target <- target_id}
  if(!is.null(label))item$label <- label
  if(!is.null(metadata))item$metadata <- .de_map(metadata)
  if(!is.null(BpmnParams))item$metadata <- .de_bpmn_metadata(item$metadata,BpmnParams,kind)
  if(all(vapply(c(list(label,ports,metadata,BpmnParams,source_id,target_id),configs),is.null,logical(1)))).de_fail("Specify a targeted property")
  d[[collection]][[i]] <- item
 } else {
  if(any(!vapply(c(list(label,ports,BpmnParams,source_id,target_id),configs),is.null,logical(1)))).de_fail("Specify target for node/edge properties")
  if(!is.null(title))d$title <- title
  for(name in names(global))if(!is.null(global[[name]]))d[[name]] <- .de_config(global[[name]],name)
  if(!is.null(metadata))d$metadata <- .de_map(metadata)
  for(name in c("nodes","edges")) for(item in .de_table(if(name=="nodes")nodes else edges,if(name=="nodes")"node" else "edge")) {
    if(any(vapply(d[[name]],function(n)identical(.de_key(n$id),.de_key(item$id)),logical(1)))).de_fail("Use target to edit an existing identity")
    d[[name]] <- append(d[[name]],list(item))
  }
  removed <- vapply(remove_nodes,.de_key,character(1));removededges <- vapply(remove_edges,.de_key,character(1))
  if(length(setdiff(removed,vapply(d$nodes,function(n).de_key(n$id),character(1))))||length(setdiff(removededges,vapply(d$edges,function(n).de_key(n$id),character(1))))).de_fail("Unknown removal target")
  if(cascade) {
   repeat {more <- setdiff(vapply(Filter(function(n)!is.null(n$NodeParams$parent)&&.de_key(n$NodeParams$parent) %in% removed,d$nodes),function(n).de_key(n$id),character(1)),removed);if(!length(more))break;removed <- c(removed,more)}
   removededges <- unique(c(removededges,vapply(Filter(function(x).de_key(x$source) %in% removed||.de_key(x$target) %in% removed,d$edges),function(x).de_key(x$id),character(1))))
  }
  d$nodes <- Filter(function(n)!.de_key(n$id) %in% removed,d$nodes);d$edges <- Filter(function(n)!.de_key(n$id) %in% removededges,d$edges)
  motion <- d$metadata[["diagramEngineMotion"]]
  if (!is.null(motion) && (length(removed) || length(removededges))) {
   dropped <- list(node = removed, edge = removededges)
   motion$tracks <- Filter(function(track) !.de_key(track$target) %in% dropped[[track$kind]], motion$tracks)
   d$metadata[["diagramEngineMotion"]] <- if (length(motion$tracks) || length(motion$events)) motion else NULL
  }
 }
 # The input was fully validated by Open. Non-structural edits cannot alter
 # endpoint, port or containment invariants; validate only their changed record.
 if(!is.null(target)&&is.null(NodeParams)&&is.null(NodeContentParams)&&is.null(ports)&&is.null(source_id)&&is.null(target_id)&&is.null(EdgeParams)) {
  .de_data(item)
  if(!is.character(item$label)||length(item$label)!=1L||is.null(names(item$metadata))).de_fail("Invalid label or metadata")
  return(.de_checked(d,remember=TRUE))
 }
 .de_validate(.de_positions(d,before))
}
Rename <- function(document,target,new_id,kind="node") {
 d <- Open(document);.de_id(new_id);if(identical(d$format,"DiagramEngineDocument")).de_fail("Rename an identity on an individual document page");if(!kind %in% c("node","edge")).de_fail("kind is node or edge")
 i <- which(vapply(d[[paste0(kind,"s")]],function(n)identical(.de_key(n$id),.de_key(target)),logical(1)));if(!length(i)).de_fail("Unknown target")
 d[[paste0(kind,"s")]][[i]]$id <- new_id
 if(kind=="node") {
  d$nodes <- lapply(d$nodes,function(n){if(!is.null(n$NodeParams$parent)&&identical(.de_key(n$NodeParams$parent),.de_key(target)))n$NodeParams$parent <- new_id;n})
  d$edges <- lapply(d$edges,function(x){for(role in c("source","target"))if(identical(.de_key(x[[role]]),.de_key(target)))x[[role]] <- new_id;x})
 }
 motion <- d$metadata[["diagramEngineMotion"]]
 if (!is.null(motion)) {
  motion$tracks <- lapply(motion$tracks, function(track) {
   if (identical(track$kind, kind) && identical(.de_key(track$target), .de_key(target))) track$target <- new_id
   track
  })
  d$metadata[["diagramEngineMotion"]] <- motion
 }
 .de_validate(d)
}
.de_number <- function(x){
 if(x==0)return(if(1/x == -Inf)"-0.0" else "0")
 if(abs(x)<=9007199254740991&&x==trunc(x))return(sprintf("%.0f",x))
 text <- trimws(formatC(x,digits=17,format="g"))
 if(abs(x)>9007199254740991&&!grepl("[.eE]",text))paste0(text,".0") else text
}
.de_json <- function(d, tabulate=FALSE){
 # Cache repeated keys/string literals per serialization. Numeric formatting stays
 # at 17 significant digits; jsonlite's shorter numeric output is not substituted.
 records <- new.env(hash=TRUE,parent=emptyenv())
 strings <- new.env(hash=TRUE,parent=emptyenv())
 numbers <- new.env(hash=TRUE,parent=emptyenv())
 param_names <- names(.de_schema()$params)
 quote <- function(x){
  if(nchar(x,type="bytes")>1024L)return(as.character(jsonlite::toJSON(x,auto_unbox=TRUE)))
  k <- if(Encoding(x)=="UTF-8")paste0("u",paste(as.integer(charToRaw(enc2utf8(x))),collapse=",")) else paste0("s",x)
  v <- strings[[k]]
  if(!is.null(v))return(v)
  simple <- !grepl('[^ -~]',x,perl=TRUE,useBytes=TRUE)&&!grepl('"',x,fixed=TRUE)&&!grepl(intToUtf8(92),x,fixed=TRUE)
  v <- if(simple)paste0('"',x,'"') else as.character(jsonlite::toJSON(x,auto_unbox=TRUE))
  strings[[k]] <- v
  v
 }
 encode <- function(x,role=""){
  if(is.null(x))return("null")
  if(is.list(x)){
   cacheable <- role %in% param_names
   if(cacheable){
    previous <- records[[role]]
    if(!is.null(previous)&&identical(x,previous$value,num.eq=FALSE,single.NA=FALSE,attrib.as.set=FALSE))return(previous$json)
   }
   n <- names(x)
   if (tabulate && is.null(n) && role %in% c("nodes","edges") && length(x) >= 8L && is.list(x[[1L]]) && length(names(x[[1L]]))) {
    rows <- encode_column(x, role)
    return(paste0("[",paste(rows,collapse=","),"]"))
   }
   if(is.null(n))json <- paste0("[",paste(vapply(x,encode,character(1)),collapse=","),"]")
   else {
    fields <- vapply(seq_along(x),function(i)encode(x[[i]],n[[i]]),character(1))
    json <- paste0("{",if(length(x))paste(paste0(vapply(n,quote,character(1),USE.NAMES=FALSE),":",fields),collapse=",") else "","}")
   }
   if(cacheable)records[[role]] <- list(value=x,json=json)
   return(json)
  }
  if(length(x)!=1L).de_fail("Use lists for JSON arrays; scalar metadata only outside lists")
  if(is.numeric(x)){
   if(x==0||x==trunc(x)||!nzchar(role)||nchar(role,type="bytes")>128L)return(.de_number(x))
   previous <- numbers[[role]]
   if(!is.null(previous)&&identical(x,previous$value,num.eq=FALSE))return(previous$json)
   json <- .de_number(x)
   numbers[[role]] <- list(value=x,json=json)
   return(json)
  }
  if(is.logical(x))return(if(x)"true" else "false")
  quote(x)
 }
 # A native panel of nodes or edges repeats the same ordered fields.
 # Encode shared values once and assemble varying fields in the original order.
 encode_column <- function(values, role) {
  first <- values[[1L]]
  same <- function(value) identical(value,first,num.eq=FALSE,single.NA=FALSE,attrib.as.set=FALSE)
  if (all(vapply(values,same,logical(1)))) return(rep(encode(first,role),length(values)))
  fields <- names(first)
  if (is.list(first) && length(fields) &&
      all(vapply(values,function(x) is.list(x) && identical(names(x),fields),logical(1)))) {
   parts <- vector("list",2L*length(fields)+1L)
   for (j in seq_along(fields)) {
    key <- fields[[j]]
    column <- lapply(values,`[[`,j)
    parts[[2L*j-1L]] <- paste0(if(j==1L) "{" else ",",quote(key),":")
    parts[[2L*j]] <- encode_column(column,key)
   }
   parts[[length(parts)]] <- "}"
   return(do.call(paste0,parts))
  }
  vapply(values,encode,character(1),role=role,USE.NAMES=FALSE)
 }

 encode(d)
}
Save <- function(document,path){
 value <- Open(document)
 text <- enc2utf8(.de_json(value))
 # Scene archives use the original fixture terminator on every host.
 if(identical(value$format,"DiagramEngineScene3D")) writeBin(charToRaw(paste0(text,"\r\n")),path)
 else writeLines(text,path,useBytes=TRUE)
 invisible(path)
}
.de_upgrade <- function(d){
 if(is.list(d)&&identical(d$format,"DiagramEngine")&&is.numeric(d$version)&&length(d$version)==1L&&d$version==1){
  additions <- list(NodeStyleParams=c("radius"),ThemeParams=c("node_background","selection_color"),LayoutParams=c("fit_groups","padding","header"),EditorParams=c("palette","grid_visible","guides"))
  add <- function(value,name){if(is.list(value))for(k in additions[[name]])if(!k %in% names(value))value[k] <- list(.de_schema()$params[[name]][[k]]$default);value}
  for(name in names(additions))if(name=="NodeStyleParams")d$nodes <- lapply(d$nodes,function(n){n[[name]] <- add(n[[name]],name);n}) else d[[name]] <- add(d[[name]],name)
  d$version <- 2L
 }
 if(is.list(d)&&identical(d$format,"DiagramEngine")&&is.numeric(d$version)&&length(d$version)==1L&&d$version==2){
  d$edges <- lapply(d$edges,function(e){if(is.list(e)&&is.list(e$EdgeParams))for(k in c("label_offset_x","label_offset_y"))if(!k %in% names(e$EdgeParams))e$EdgeParams[k] <- list(0);e});d$version <- 3L
 }
 if(is.list(d)&&identical(d$format,"DiagramEngine")&&is.numeric(d$version)&&length(d$version)==1L&&d$version==3){d$nodes <- lapply(d$nodes,function(n){if(is.list(n)&&!"NodeContentParams" %in% names(n))n$NodeContentParams <- .de_config(DiagramEngine::NodeContentParams(),"NodeContentParams");n});d$version <- 4L}
 if(is.list(d)&&identical(d$format,"DiagramEngine")&&is.numeric(d$version)&&length(d$version)==1L&&d$version==4){d$nodes <- lapply(d$nodes,function(n){if(is.list(n)&&is.list(n$ports))n$ports <- lapply(n$ports,function(p){if(is.list(p))for(k in c("value_type","max_connections"))if(!k %in% names(p))p[k] <- list(.de_schema()$params$Port[[k]]$default);p});n});d$version <- 5L}
 if(is.list(d)&&identical(d$format,"DiagramEngine")&&is.numeric(d$version)&&length(d$version)==1L&&d$version==5){
  d$edges <- lapply(d$edges,function(e){if(is.list(e)&&is.list(e$EdgeParams)&&!"waypoints" %in% names(e$EdgeParams))e$EdgeParams$waypoints <- list();e})
  d$version <- 6L
 };d
}
.de_read_native <- function(path) {
 text <- paste(readLines(path,encoding="UTF-8",warn=FALSE),collapse="\n")
 # Skip JSON strings and floating literals when inspecting long integer tokens.
 integers <- gregexpr('"(?:[^"\\\\]++|\\\\.)*+"(*SKIP)(*F)|(?<![0-9.eE+-])-?[0-9]{16,}(?![0-9.eE])',
                      text,perl=TRUE,useBytes=TRUE)
 tokens <- regmatches(text,integers)[[1L]]
 if(length(tokens)&&any(abs(as.numeric(tokens))>9007199254740991))
  .de_fail("Use a string for an exact integer outside the safe range")
 jsonlite::fromJSON(text,simplifyVector=FALSE)
}
DiagramDocument <- function(pages, title="Untitled document") {
 if(!is.character(title)||length(title)!=1L||is.na(title)||!nzchar(trimws(title))).de_fail("Document title must be nonblank text")
 if(!is.list(pages)||!is.null(names(pages))||!length(pages)).de_fail("A document requires at least one diagram page")
 if(!all(vapply(pages,function(page)is.list(page)&&identical(page$format,"DiagramEngine"),logical(1)))).de_fail("Each document page must be a native diagram")
 pages <- lapply(pages,Open)
 if(anyDuplicated(vapply(pages,function(page).de_key(page$id),character(1)))).de_fail("Document page identities must be distinct")
 list(format="DiagramEngineDocument",version=1L,title=title,pages=pages)
}
Open <- function(source) {
 if(!is.list(source)){
  if(!is.character(source)||length(source)!=1L||!file.exists(source)).de_fail("Open requires a native value or existing file")
  source <- .de_read_native(source)
 }
 if(identical(source$format,"DiagramEngineScene3D"))return(.s3d_open(source))
 if(identical(source$format,"DiagramEngineComposition"))return(.de_open_composition(source))
 if(identical(source$format,"DiagramEngineDocument")){
  if(length(source)!=4L||!setequal(names(source),c("format","version","title","pages"))||
     !is.numeric(source$version)||length(source$version)!=1L||is.na(source$version)||source$version!=1)
   .de_fail("Unsupported DiagramEngine document")
  return(DiagramDocument(source$pages,source$title))
 }
 cached <- .de_checked(source)
 if(!is.null(cached))return(cached)
 .de_validate(.de_upgrade(source))
}
.de_literal <- function(v,language) {
 if(is.null(v))return(if(language=="python")"None" else "NULL")
 if(is.list(v)) {
  names <- names(v);named <- !is.null(names)
  if(language=="python")return(paste0(if(named)"{" else "[",paste(vapply(seq_along(v),function(i)paste0(if(named)paste0(.de_literal(names[[i]],language),": ") else "",.de_literal(v[[i]],language)),character(1)),collapse=", "),if(named)"}" else "]"))
  return(paste0(if(named&&!length(v))"structure(list(), names=character())" else "list(",paste(vapply(seq_along(v),function(i)paste0(if(named)paste0(.de_literal(names[[i]],language)," = ") else "",.de_literal(v[[i]],language)),character(1)),collapse=", "),if(named&&!length(v))"" else ")"))
 }
 if(is.logical(v))return(if(language=="python")if(v)"True" else "False" else if(v)"TRUE" else "FALSE")
 if(is.numeric(v))return(.de_number(v))
 raw <- gsub(paste0(intToUtf8(92),"/"),"/",as.character(jsonlite::toJSON(v,auto_unbox=TRUE,digits=NA)),fixed=TRUE)
 paste(vapply(utf8ToInt(enc2utf8(raw)),function(cp)if(cp<128L)intToUtf8(cp) else paste0(intToUtf8(92),if(cp<=65535L)paste0("u",sprintf("%04x",cp)) else paste0("U",sprintf("%08x",cp))),character(1)),collapse="")
}
Code <- function(document,language="r",mode="concise") {
 d <- Open(document)
 if(identical(d$format,"DiagramEngineScene3D")){
  if(!is.character(language)||length(language)!=1L||!language %in% c("r","python")).de_fail("Code language is r or python")
  if(!is.character(mode)||length(mode)!=1L||!mode %in% c("concise","complete")).de_fail("Code mode is concise or complete")
  # scene_json stays text so the shared emitter keeps the canonical number lexemes.
  return(.de_kernel(list(operation="codeScene3D",scene_json=.de_json(d),language=language,mode=mode)))
 }
 if(identical(d$format,"DiagramEngineComposition")).de_fail("Use Save for compositions and Code for the contained diagram")
 if(!is.character(language)||length(language)!=1L||!language %in% c("r","python")).de_fail("Code language is r or python")
 if(!is.character(mode)||length(mode)!=1L||!mode %in% c("concise","complete")).de_fail("Code mode is concise or complete")
 if(identical(d$format,"DiagramEngineDocument")){
  operator <- if(language=="python")" = " else " <- "
  prelude <- if(language=="python")"from diagramengine import *" else "library(DiagramEngine)"
  ids <- paste0("page_",seq_along(d$pages))
  blocks <- vapply(seq_along(ids),function(i){
   block <- substring(Code(d$pages[[i]],language,mode),nchar(prelude)+2L)
   sub(paste0("(?m)^diagram",operator),paste0(ids[i],operator),block,perl=TRUE)
  },character(1))
  pages <- paste0(if(language=="python")"[" else "list(",paste(ids,collapse=", "),if(language=="python")"]" else ")")
  return(paste0(prelude,"\n",paste(blocks,collapse="\n"),"\ndiagram",operator,"DiagramDocument(",pages,", title=", .de_literal(d$title,language),")\n"))
 }
 full <- mode=="complete";eq <- if(language=="python")"=" else " = "
 pair <- function(k,v)paste0(k,eq,.de_literal(v,language))
 param <- function(name,value){fields <- names(value);if(!full)fields <- fields[vapply(fields,function(k)isTRUE(.de_schema()$params[[name]][[k]]$required)||!identical(value[[k]],.de_schema()$params[[name]][[k]]$default,num.eq=FALSE),logical(1))];if(!length(fields))return(NULL);paste0(name,"(",paste(vapply(fields,function(k)pair(k,value[[k]]),character(1)),collapse=", "),")")}
 configs <- function(fields,names,value){for(name in names){rendered <- param(name,value[[name]]);if(!is.null(rendered))fields <- c(fields,paste0(name,eq,rendered))};fields}
 seq <- function(x)paste0(if(language=="python")"[" else "list(",if(length(x))paste0("\n    ",paste(x,collapse=",\n    "),"\n  ") else "",if(language=="python")"]" else ")")
 call <- function(name,fields){line <- paste0(name,"(",paste(fields,collapse=", "),")");if(nchar(line)<=110L)line else paste0(name,"(\n      ",paste(fields,collapse=",\n      "),"\n    )")}
 ns <- vapply(d$nodes,function(n){fields <- pair("id",n$id);if(full||nzchar(n$label))fields <- c(fields,pair("label",n$label));fields <- configs(fields,c("NodeParams","NodeStyleParams","ImageParams","NodeContentParams"),n);if(full||length(n$ports))fields <- c(fields,paste0("ports",eq,if(language=="python")"[" else "list(",paste(vapply(n$ports,function(p)param("Port",p),character(1)),collapse=", "),if(language=="python")"]" else ")"));if(full||length(n$metadata))fields <- c(fields,pair("metadata",n$metadata));call("Node",fields)},character(1))
 es <- vapply(d$edges,function(n){fields <- vapply(c("id","source","target"),function(k)pair(k,n[[k]]),character(1));if(full||nzchar(n$label))fields <- c(fields,pair("label",n$label));fields <- configs(fields,c("EdgeParams","EdgeStyleParams"),n);if(full||length(n$metadata))fields <- c(fields,pair("metadata",n$metadata));call("Edge",fields)},character(1))
 incremental <- language=="r"&&length(ns)+length(es)>128L
 prelude <- if(incremental)paste0("diagram_nodes <- vector(\"list\", ",length(ns),")\n",paste(vapply(seq_along(ns),function(i)paste0("diagram_nodes[[",i,"]] <- ",ns[[i]]),character(1)),collapse="\n"),"\ndiagram_edges <- vector(\"list\", ",length(es),")\n",paste(vapply(seq_along(es),function(i)paste0("diagram_edges[[",i,"]] <- ",es[[i]]),character(1)),collapse="\n"),"\n\n") else ""
 args <- c(paste0("nodes",eq,if(incremental)"diagram_nodes" else seq(ns)),paste0("edges",eq,if(incremental)"diagram_edges" else seq(es)),pair("id",d$id),pair("title",d$title))
 args <- configs(args,c("ThemeParams","LayoutParams","EditorParams","InteractionParams","ViewportParams"),d)
 if(full||length(d$metadata))args <- c(args,pair("metadata",d$metadata))
 paste0(if(language=="python")"from diagramengine import *\n\ndiagram = " else paste0("library(DiagramEngine)\n\n",prelude,"diagram <- "),"Diagram(\n  ",paste(args,collapse=",\n  "),"\n)\n")
}
# Capture the installed htmltools representation when the package is built.
# Only use this for complete, already escaped engine markup. Arbitrary user
# text still goes through its context-specific encoder before reaching here.
.de_html <- local({
  tag_attributes <- attributes(htmltools::HTML(""))
  function(markup) {
    attributes(markup) <- tag_attributes
    markup
  }
})

AssetParts <- local({
 cached <- NULL
 function(){
 if(!is.null(cached))return(cached)
 root <- file.path(getNamespaceInfo(asNamespace("DiagramEngine"),"path"),"assets")
 read <- function(name) {
   path <- file.path(root,name)
   con <- file(path,"rb",raw=TRUE)
   on.exit(close(con))
   size <- file.size(path)
   # The historical wire format strips one final newline. Exclude it
   # at the read boundary instead of running a regex over the entire bundle.
   if (size > 0) {
     seek(con,size-1L)
     tail <- readBin(con,"raw",1L)
     if (tail %in% as.raw(c(10,13))) {
       size <- size-1L
       if (tail == as.raw(10) && size > 0) {
         seek(con,size-1L)
         if (readBin(con,"raw",1L) == as.raw(13)) size <- size-1L
       }
     }
     seek(con,0)
   }
   value <- rawToChar(readBin(con,"raw",size))
   Encoding(value) <- "UTF-8"
   if (startsWith(value,"\ufeff")) value <- sub("^\ufeff","",value,perl=TRUE)
   if (grepl("\r",value,fixed=TRUE,useBytes=TRUE)) value <- gsub("\r\n?","\n",value,perl=TRUE,useBytes=TRUE)
   Encoding(value) <- "UTF-8"
   value
 }
 script <- gsub("</script",paste0("<",intToUtf8(92),"/script"),read("runtime.js"),fixed=TRUE,useBytes=TRUE)
 script <- gsub("</style><script",paste0("<",intToUtf8(92),"/style><script"),script,fixed=TRUE,useBytes=TRUE)
 Encoding(script) <- "UTF-8"
 cached <<- list(style=read("style.css"),script=script,
                 style_attr=' data-diagramengine-assets="style"',script_attr=' data-diagramengine-assets="runtime"')
 cached
 }
})
Assets <- local({
 cached <- NULL
 function() {
   if (is.null(cached)) {
     parts <- AssetParts()
     cached <<- .de_html(paste0("<style",parts$style_attr,">",parts$style,
       "</style><script",parts$script_attr,">",parts$script,"</script>"))
   }
   cached
 }
})
# Keep one exact snapshot for repeated 2D exports. Open() still validates
# each public request; the witness here covers only the emitted document JSON.
.de_render_json <- local({
 previous <- NULL
 encoded <- NULL
 function(document) {
  if (!identical(document$format,"DiagramEngine")) return(.de_json(document))
  bytes <- serialize(document,NULL,version=3)
  if (identical(bytes,previous)) return(encoded)
  value <- .de_json(document,tabulate=TRUE)
  if (length(bytes) <= 4L*1024L*1024L && nchar(value,type="bytes") <= 4L*1024L*1024L) {
   previous <<- bytes
   encoded <<- value
  }
  value
 }
})
.de_render_native <- function(document,assets,mode,standalone=FALSE,review=NULL){
 raw <- .de_render_json(document)
 packed <- FALSE
 book <- identical(document$format,"DiagramEngineDocument")
 if(standalone&&!book&&nchar(raw,type="bytes")>=256L*1024L){
  encoded <- jsonlite::base64_enc(memCompress(charToRaw(enc2utf8(raw)),type="gzip"))
  if(nchar(encoded,type="bytes")<nchar(raw,type="bytes")){raw <- encoded;packed <- TRUE}
 }
 if(!packed)raw <- gsub("<",paste0(intToUtf8(92),"u003c"),raw,fixed=TRUE)
 review_payload <- if(is.null(review))"" else paste0('<script type="application/json" data-de-review>',
  gsub("<",paste0(intToUtf8(92),"u003c"),.de_json(review),fixed=TRUE),'</script>')
 review_option <- if(is.null(review))"" else ',review:w.querySelector("[data-de-review]").textContent'
 .de_html(paste0('<section class="diagramengine-embed">',if(assets)Assets() else "",
  '<div data-de-mount></div><script type="',if(packed)"application/octet-stream" else "application/json",
  '" data-de-value>',raw,'</script>',review_payload,'<script>(()=>{const w=document.currentScript.closest(".diagramengine-embed");',
  'if(!globalThis.DiagramEngineRuntime)throw Error("Load DiagramEngine Assets first");',
  'DiagramEngineRuntime.',if(book)"mountDocument" else if(packed)"mountPacked" else "mount",
  '(w.querySelector("[data-de-mount]"),w.querySelector("[data-de-value]").textContent,{mode:',.de_json(mode),review_option,'});})();</script></section>'))
}
Render <- function(document,assets=TRUE,mode="author"){
 if(!is.character(mode)||length(mode)!=1L||is.na(mode)||!mode %in% c("author","reader")).de_fail("mode must be author or reader")
 if(!is.logical(assets)||length(assets)!=1L||is.na(assets)).de_fail("assets must be boolean")
 value <- Open(document)
 if(identical(value$format,"DiagramEngineScene3D")).de_fail("Render does not embed scene3d; Export HTML for the WebGL2 view")
 if(identical(value$format,"DiagramEngineComposition"))return(.de_render_composition(value,assets,mode))
 .de_render_native(value,assets,mode)
}
Export <- function(document,path,format=NULL,mode="author",node="node",timeout=60,PptxFrameParams=NULL,SlideExportParams=NULL) {
 if(!is.character(mode)||length(mode)!=1L||is.na(mode)||!mode %in% c("author","reader")).de_fail("mode must be author or reader")
 d <- Open(document);if(is.null(format))format <- tolower(tools::file_ext(path))
 if(mode!="author"&&format!="html").de_fail("mode applies only to HTML presentation; native/code exports preserve the canonical document")
 if(format=="json")return(Save(d,path))
 if(identical(d$format,"DiagramEngineScene3D")){
  if(!is.null(PptxFrameParams)||!is.null(SlideExportParams))
   .de_fail("Scene3D sheet export fits each view to the page. Slide frame options apply to native diagrams")
  if(format=="html"){
   raw <- .de_kernel(list(operation="compileScene3D",scene=d),node,timeout)
   writeBin(charToRaw(enc2utf8(raw)),path)
   return(invisible(path))
  }
  if(!format %in% c("svg","pdf","pptx")).de_fail("Scene3D exports html, svg, pdf or pptx")
  # scene_json stays text so both hosts hand the kernel the same canonical bytes.
  result <- .de_kernel(list(operation="exportScene3D",scene_json=.de_json(d),format=format),node,timeout)
  bytes <- if(identical(result$encoding,"base64")) jsonlite::base64_dec(result$body) else charToRaw(enc2utf8(result$body))
  writeBin(bytes, path)
  return(invisible(path))
 }
 if(identical(d$format,"DiagramEngineComposition")){
  if(format!="html").de_fail("Analytical compositions export HTML or JSON. Export the contained diagram separately for static or editable output")
  writeLines(enc2utf8(paste0('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Analytical composition</title><body>',.de_render_composition(d,TRUE,mode),'</body></html>')),path,useBytes=TRUE)
  return(invisible(path))
 }
 if(identical(d$format,"DiagramEngineDocument")){
  if(format=="pptx"){
   if(!is.null(PptxFrameParams)||!is.null(SlideExportParams))
    .de_fail("Document PowerPoint uses a common widescreen frame; export an individual page for custom slide options")
   return(invisible(.de_slides_export(d,path,NULL,NULL)))
  }
  if(!format %in% c("html","python","py","r")).de_fail("Export this format from an individual document page")
 }
 if(format %in% c("mermaid","mmd","dot","drawio","xml","bpmn")){fmt <- switch(format,mmd="mermaid",xml="drawio",format);raw <- .de_kernel(list(operation="export",document=d,format=fmt),node,timeout);writeLines(enc2utf8(raw),path,useBytes=TRUE);return(invisible(path))}
 if(format=="pptx"){if(!is.null(PptxFrameParams)||!is.null(SlideExportParams)){manifest <- .de_slides_export(d,path,PptxFrameParams,SlideExportParams);Save(d,paste0(tools::file_path_sans_ext(path),".diagram.json"));return(invisible(manifest))};.de_pptx(d,path);Save(d,paste0(tools::file_path_sans_ext(path),".diagram.json"));return(invisible(path))}
 if(format %in% c("r","py","python"))raw <- Code(d,if(format=="r")"r" else "python")
 else if(format=="html")raw <- paste0('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>',htmltools::htmlEscape(d$title),'</title><body style="margin:0">',.de_render_native(d,TRUE,mode,standalone=TRUE),'</body></html>')
 else if(format=="svg").de_fail("SVG is a browser export: Render, then Export > svg or component.Export('svg')")
 else .de_fail("Export format is json, html, pptx, svg, python, r, mermaid, dot, drawio or bpmn. Use a file extension such as .html. PNG is a browser operation")
 writeLines(enc2utf8(raw),path,useBytes=TRUE);invisible(path)
}
Discover <- function(operation=NULL) {n <- c(names(.de_schema()$params),"PptxFrameParams","SlideExportParams","SlideTargetParams","Node","Edge","Diagram","DiagramDocument","ComponentParams","SelectionBinding","CompositionParams","Composition","UpdateComponent","PreparePublication","ChartSeries","ChartSlideParams","TableSlideParams","TextSlideParams","ExportCompositionSlides","TypographyParams","DesignSpacingParams","DesignParams","Restyle","PublicationParams","PublicationEditorialParams","ComposePublication","RefreshPublication","ExportPublicationReview","SourceIndex","SourceDecompositionParams","DecomposeSource","SourceWorkspace","ComposeSourcePublication","SourceDeliveryParams","SelectSourcePublication","Update","Rename","RenamePort","Inspect","CompareRevisions","ReconcileRevisions","Save","Open","Code","Render","Assets","Export","Group","Ungroup","Align","Arrange","ArrangeForFrame","FitLabels","FitContainers","ReviewRoutes","SeparateCaptions","SeparateChannels","InsertStep","ResizeNode","ReplaceShape","ReorderStep","MoveStep","MoveSection","Template","RadialInstrument","PolarPlacement","PolarReadingParams","PolarScaleParams","IsometricBlock","ProjectScene","ProjectionEmitterParams","ProjectionLightParams","ProjectionMaterialParams","ProjectionShadowParams","ProjectionParams","SpatialPart","SurfaceParams","EquipmentParams","CircuitParams","InstrumentParams","SurfacePort","SurfaceWaypoint","ProjectedRoute","SignalBundle","CopySection","PasteSection","RemoveStep","AddToSlide","Import","PublishSource","RenderPreview","ComparePreviews","ExploreLayouts","InspectPreview","ExportReviewedDiagram","ImportKubernetes","ImportGitHubWorkflow","ImportPythonSource","ImportJavaScriptSource","ImportPythonProject","ImportRPackageSource","ImportPDFNavigation","ImportOpenAPI","ImportSQLiteSchema","ImportCompose","ImportNpmLock","ImportGoModule","ReconstructRaster","AssetParts","ValidateAppearance","ValidateBpmn","BpmnDecision","BpmnTaskTime","TraceBpmn","AnalyzeDependencies","DependencyView",.de_motion_names,.de_scene3d_names);if(!is.null(operation)&&!operation %in% n).de_fail("Unknown public operation");out <- lapply(n,function(x)formals(getExportedValue("DiagramEngine",x)));names(out) <- n;if(is.null(operation))out else out[operation]}

# One compiler for host layout and external formats; no second model or shell evaluation.
.de_kernel <- function(request,node="node",timeout=60) {
 if(!is.character(node)||length(node)!=1L||is.na(node)||!nzchar(node)).de_fail("node must name a Node.js18+ executable")
 if(!is.numeric(timeout)||length(timeout)!=1L||!is.finite(timeout)||timeout<=0).de_fail("timeout must be positive seconds")
 studio_node <- if(identical(node,"node"))Sys.getenv("DIAGRAMENGINE_STUDIO_NODE") else ""
 executable <- Sys.which(if(nzchar(studio_node))studio_node else node)
 if(!nzchar(executable)).de_fail("This operation requires Node.js18+; set node to its executable path")
 input <- tempfile();output <- tempfile();errors <- tempfile();on.exit(unlink(c(input,output,errors)),add=TRUE)
 writeLines(enc2utf8(.de_json(request)),input,useBytes=TRUE)
 if(nzchar(studio_node)){
  previous <- Sys.getenv("ELECTRON_RUN_AS_NODE",unset=NA_character_)
  on.exit(if(is.na(previous))Sys.unsetenv("ELECTRON_RUN_AS_NODE") else Sys.setenv(ELECTRON_RUN_AS_NODE=previous),add=TRUE)
  Sys.setenv(ELECTRON_RUN_AS_NODE="1")
 }
 status <- system2(executable,args=shQuote(system.file("assets/kernel.mjs",package="DiagramEngine",mustWork=TRUE)),stdin=input,stdout=output,stderr=errors,timeout=timeout)
 if(status!=0).de_fail(paste("Native operation refused:",paste(readLines(errors,warn=FALSE,encoding="UTF-8"),collapse=" ")))
 jsonlite::fromJSON(paste(readLines(output,warn=FALSE,encoding="UTF-8"),collapse="\n"),simplifyVector=FALSE)
}
Group <- function(document,ids,id,label="Group",node="node",timeout=60) {
 if((!is.list(ids)&&!is.atomic(ids))||!is.null(dim(ids))).de_fail("ids must be an explicit sequence")
 Open(.de_kernel(list(operation="group",document=Open(document),ids=unname(as.list(ids)),
                     id=id,label=label),node,timeout))
}
Ungroup <- function(document,ids,node="node",timeout=60) {
 if((!is.list(ids)&&!is.atomic(ids))||!is.null(dim(ids))).de_fail("ids must be an explicit sequence")
 Open(.de_kernel(list(operation="ungroup",document=Open(document),ids=unname(as.list(ids))),node,timeout))
}
Align <- function(document,ids,mode,node="node",timeout=60) {
 if(!is.list(ids)&&!is.atomic(ids)).de_fail("ids must be an explicit sequence")
 Open(.de_kernel(list(operation="align",document=Open(document),ids=as.list(ids),mode=mode),node,timeout))
}
Arrange <- function(document,ids=NULL,fixed=list(),LayoutParams=NULL,node="node",timeout=60) {
 d <- Open(document);if(!is.null(LayoutParams))d$LayoutParams <- .de_config(LayoutParams,"LayoutParams")
 if(!is.null(ids)&&!is.list(ids)&&!is.atomic(ids)).de_fail("ids must be an explicit sequence")
 if(!is.list(fixed)&&!is.atomic(fixed)).de_fail("fixed must be an explicit sequence")
 radial <- d$LayoutParams$algorithm=="elk-radial"
 result <- .de_kernel(list(operation="arrange",document=d,ids=if(is.null(ids))NULL else as.list(ids),
                           fixed=as.list(fixed),geometry_only=radial),node,timeout)
 if(!radial)return(Open(result))
 if(!is.list(result)||!is.null(names(result))||length(result)!=length(d$nodes)).de_fail("Invalid radial geometry result")
 for(i in seq_along(result)){
  point <- result[[i]]
  if(!is.list(point)||!is.null(names(point))||length(point)!=2L||
     !all(vapply(point,function(value)is.numeric(value)&&length(value)==1L,logical(1))))
   .de_fail("Invalid radial geometry result")
  d$nodes[[i]]$NodeParams$x <- point[[1L]]
  d$nodes[[i]]$NodeParams$y <- point[[2L]]
 }
 .de_validate(d)
}
ArrangeForFrame <- function(document,width=1080,height=608,reflow=FALSE,minimum_font_size=0,node="node",timeout=60) {
 frame <- list(width=width,height=height,reflow=reflow,minimumFontSize=minimum_font_size)
 Open(.de_kernel(list(operation="arrangeForFrame",document=Open(document),frame=frame),node,timeout))
}
FitLabels <- function(document,ids=NULL,node="node",timeout=60) {
 if(!is.null(ids)&&(!is.list(ids)&&!is.atomic(ids)||!is.null(dim(ids))))
  .de_fail("ids must be an explicit sequence")
 Open(.de_kernel(list(operation="fitLabels",document=Open(document),
                     ids=if(is.null(ids))NULL else unname(as.list(ids))),node,timeout))
}
FitContainers <- function(document,ids=NULL,node="node",timeout=60) {
 if(!is.null(ids)&&(!is.list(ids)&&!is.atomic(ids)||!is.null(dim(ids))))
  .de_fail("ids must be an explicit sequence")
 Open(.de_kernel(list(operation="fitContainers",document=Open(document),
                     ids=if(is.null(ids))NULL else unname(as.list(ids))),node,timeout))
}
ReviewRoutes <- function(document,node="node",timeout=60) {
 .de_kernel(list(operation="reviewRoutes",document=Open(document)),node,timeout)
}
SeparateCaptions <- function(document,ids=NULL,node="node",timeout=60,attach_to_route=FALSE) {
 if(!is.null(ids)&&!is.list(ids)&&!is.atomic(ids)).de_fail("ids must be an explicit sequence")
 if(!is.logical(attach_to_route)||length(attach_to_route)!=1L||is.na(attach_to_route)).de_fail("Choose true or false for attach_to_route")
 result <- .de_kernel(list(operation="separateCaptions",document=Open(document),
                           ids=if(is.null(ids))NULL else unname(as.list(ids)),attach_to_route=attach_to_route),node,timeout)
 result$document <- Open(result$document)
 result
}
SeparateChannels <- function(document,ids,node="node",timeout=60) {
 if(!is.list(ids)&&!is.atomic(ids)).de_fail("ids must be an explicit sequence")
 result <- .de_kernel(list(operation="separateChannels",document=Open(document),ids=unname(as.list(ids))),node,timeout)
 result$document <- Open(result$document)
 result
}
InsertStep <- function(document,connection,step,next_id,input_port=NULL,output_port=NULL,node="node",timeout=60,make_room=FALSE) {
 request <- list(operation="insertStep",document=Open(document),connection=connection,
                 step=step,next_id=next_id,input_port=input_port,output_port=output_port,make_room=make_room)
 Open(.de_kernel(request,node,timeout))
}
ResizeNode <- function(document,node_id,width,height,make_room=FALSE,fixed=list(),node="node",timeout=60) {
 Open(.de_kernel(list(operation="resizeNode",document=Open(document),node_id=node_id,width=width,height=height,
                      make_room=make_room,fixed=as.list(fixed)),node,timeout))
}
ReplaceShape <- function(document,node_id,shape,node="node",timeout=60) {
 Open(.de_kernel(list(operation="replaceShape",document=Open(document),node_id=node_id,shape=shape),node,timeout))
}
CopySection <- function(document,ids,node="node",timeout=60,title=NULL) {
 if(!is.list(ids)&&!is.atomic(ids)).de_fail("ids must be a sequence")
 Open(.de_kernel(list(operation="copySection",document=Open(document),ids=as.list(ids),title=title),node,timeout))
}
PasteSection <- function(document,section,x=NULL,y=NULL,node="node",timeout=60) {
 Open(.de_kernel(list(operation="pasteSection",document=Open(document),section=Open(section),x=x,y=y),node,timeout))
}
Template <- function(name,title=NULL,ThemeParams=NULL,id=NULL,node="node",timeout=60) {
 appearance <- if(is.null(ThemeParams))NULL else .de_config(ThemeParams,"ThemeParams")
 Open(.de_kernel(list(operation="template",name=name,title=title,appearance=appearance,id=id),node,timeout))
}
MoveSection <- function(document,ids,parent=NULL,x=NULL,y=NULL,node="node",timeout=60) {
 if(!is.list(ids)&&!is.atomic(ids)).de_fail("ids must be a sequence")
 Open(.de_kernel(list(operation="moveSection",document=Open(document),ids=as.list(ids),
                      parent=parent,x=x,y=y),node,timeout))
}
MoveStep <- function(document,node_id,connection,make_room=FALSE,node="node",timeout=60,compact_origin=FALSE) {
 Open(.de_kernel(list(operation="moveStep",document=Open(document),node_id=node_id,
                      connection=connection,make_room=make_room,compact_origin=compact_origin),node,timeout))
}
ReorderStep <- function(document,node_id,direction,node="node",timeout=60) {
 Open(.de_kernel(list(operation="reorderStep",document=Open(document),node_id=node_id,direction=direction),node,timeout))
}
RemoveStep <- function(document,node_id,node="node",timeout=60,compact=FALSE) {
 request <- list(operation="removeStep",document=Open(document),node_id=node_id,compact=compact)
 Open(.de_kernel(request,node,timeout))
}
ValidateBpmn <- function(document,node="node",timeout=60) {
 .de_kernel(list(operation="validateBpmn",document=Open(document)),node,timeout)
}

Import <- function(path,format=NULL,preserve=TRUE,node="node",timeout=60,page=NULL) {
 if(!is.logical(preserve)||length(preserve)!=1L||is.na(preserve)).de_fail("preserve must be boolean")
 if(is.null(format)){ext <- tolower(tools::file_ext(path));format <- switch(ext,mmd="mermaid",mermaid="mermaid",dot="dot",drawio="drawio",xml="drawio",vsdx="vsdx",bpmn="bpmn",.de_fail("Specify mermaid, dot, drawio, vsdx or bpmn format"))}
 if(!is.null(page)&&(!is.character(page)||length(page)!=1L||is.na(page)||!nzchar(page)||!identical(format,"vsdx"))).de_fail("page must be one nonempty name for VSDX import")
 if(identical(format,"vsdx")){
  input <- readBin(path,"raw",n=10000001L)
  if(length(input)>10000000L).de_fail("VSDX input exceeds the 10 MB limit")
  text <- jsonlite::base64_enc(input)
 }else text <- paste(readLines(path,warn=FALSE,encoding="UTF-8"),collapse="\n")
 Open(.de_kernel(list(operation="import",text=text,format=format,preserve=preserve,page=page),node,timeout))
}

.de_semantic_node <- function(n){
 vertices <- n$NodeParams$vertices
 if((n$NodeParams$shape=="path")!=nzchar(n$NodeParams$path)).de_fail("Path shapes require path commands; other shapes must leave path empty")
 if(n$NodeParams$shape=="polygon"){
  if(length(vertices)<3L).de_fail("Polygon requires at least three vertices and nonzero area")
  x <- vapply(vertices,function(p)p[[1]],numeric(1)); y <- vapply(vertices,function(p)p[[2]],numeric(1))
  next_vertex <- c(seq.int(2L,length(x)),1L)
  if(abs(sum(x*y[next_vertex]-y*x[next_vertex]))<1e-8).de_fail("Polygon requires at least three vertices and nonzero area")
 }else if(length(vertices)).de_fail("Vertices require polygon shape")
 c <- n$NodeContentParams;kind <- c$kind;shape <- n$NodeParams$shape
 bpmn <- n$metadata$bpmn
 if(is.list(bpmn)&&"timerDuration" %in% names(bpmn)){
  duration <- bpmn$timerDuration
  if(kind!="bpmn-timer-catch"||!is.character(duration)||length(duration)!=1L||
     trimws(duration)!=duration||!grepl(.de_schema()$params$BpmnParams$duration$pattern,duration,perl=TRUE))
   .de_fail("BPMN timer requires a positive literal day/time duration")
 }
 if(kind=="plain"&&any(nzchar(unlist(c[c("details","footer","stereotype")])))).de_fail("Technical content requires an explicit semantic kind")
 if(kind!="plain"){
  wanted <- if(kind %in% c("bpmn-start","bpmn-end","bpmn-timer-catch"))"ellipse" else if(kind %in% c("bpmn-gateway","bpmn-parallel-gateway","bpmn-inclusive-gateway"))"diamond" else NULL
  if((!is.null(wanted)&&shape!=wanted)||(is.null(wanted)&&!shape %in% c("rectangle","roundrect"))).de_fail("Semantic kind is incompatible with node shape")
  if(!is.null(wanted)&&any(nzchar(unlist(c[c("details","footer","stereotype")])))).de_fail("Event and gateway bodies cannot contain compartments")
  if(kind %in% c("bpmn-start","bpmn-end","bpmn-timer-catch")&&n$NodeParams$width!=n$NodeParams$height).de_fail("BPMN events require equal width and height")
 }
}
.de_semantic_edges <- function(d){
 starts <- new.env(hash=TRUE,parent=emptyenv());ends <- new.env(hash=TRUE,parent=emptyenv());count <- 0L
 for(n in d$nodes){kind <- n$NodeContentParams$kind;if(kind=="bpmn-start"){starts[[.de_key(n$id)]] <- TRUE;count <- count+1L}else if(kind=="bpmn-end"){ends[[.de_key(n$id)]] <- TRUE;count <- count+1L}}
 if(!count)return(invisible(NULL))
 for(e in d$edges){a <- .de_key(e$source);b <- .de_key(e$target);if(isTRUE(ends[[a]])||isTRUE(starts[[b]])||((isTRUE(starts[[a]])||isTRUE(ends[[b]]))&&e$EdgeParams$direction!="directed")).de_fail("BPMN end cannot have outgoing links; start cannot have incoming links")}
}
