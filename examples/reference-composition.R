library(DiagramEngine)

source_node <- function(row) Node(row$id,row$label,NodeParams=do.call(NodeParams,row$geometry),
                                     NodeStyleParams=do.call(NodeStyleParams,row$style))

hud_instruments <- function(rows){
 fixture <- jsonlite::fromJSON(file.path(dirname(fixture_path),"reference-hud.json"),simplifyVector=FALSE)
 retained <- placements <- list()
 for(row in rows){
  if(grepl("^(bearing-|scale-fine-)",row$id)) next
  if(grepl("^(left-|right-|hud-anchor-)",row$id)){
   g <- row$geometry
   x <- g$x+g$width/2-510; y <- g$y+g$height/2-335
   placements[[length(placements)+1]] <- PolarPlacement(source_node(row),sqrt(x*x+y*y)/285,atan2(y,x)*180/pi)
  }else retained[[length(retained)+1]] <- row
 }
 colors <- c("#9CDEBF","#F4B76C","#447D70","#549D8C","#9CDEBF","#294943")
 for(group in seq_along(fixture$controls)){
  angle <- c(166,194,346,14)[group]
  for(i in 0:5){
   n <- Node(paste0("lamp-",group-1,"-",i),NodeParams=NodeParams(shape="path",width=36,height=30,z_index=132,
    path="M .39 .5 L .44 .38 L .56 .38 L .61 .5 L .56 .62 L .44 .62 Z"),
    NodeStyleParams=NodeStyleParams(fill=colors[i+1],border_color="#A0D5C1",border_width=.55,shadow=FALSE))
   placements[[length(placements)+1]] <- PolarPlacement(n,1.23,angle+(i-2.5)*3)
  }
  n <- Node(paste0("control-",group-1),fixture$controls[[group]],
    NodeParams=NodeParams(width=100,height=30,z_index=132),
    NodeStyleParams=NodeStyleParams(fill="#102B2B",border_color="#5B9C8C",color="#D4ECDD",font_size=9,shadow=FALSE))
  placements[[length(placements)+1]] <- PolarPlacement(n,1.43,angle)
 }
 radial <- RadialInstrument("precision",225,50,diameter=570,rings=0,z_index=132,
   scales=lapply(fixture$scales,function(s)do.call(PolarScaleParams,s)),
   readings=lapply(fixture$readings,function(r)do.call(PolarReadingParams,r)),placements=placements)
 list(rows=c(retained,fixture$bezel),nodes=radial$nodes)
}

spatial_stack <- function(filename){
 fixture <- jsonlite::fromJSON(file.path(dirname(fixture_path),filename),simplifyVector=FALSE)
 parts <- lapply(fixture$parts,function(fields){
  fields$attachments <- lapply(fields$attachments,function(p)do.call(SurfaceParams,p))
  fields$circuits <- lapply(fields$circuits,function(p)do.call(CircuitParams,p))
  if(!is.null(fields$equipment)) fields$equipment <- do.call(EquipmentParams,fields$equipment)
  if(!is.null(fields$finish)) fields$finish <- do.call(ProjectionMaterialParams,fields$finish)
  do.call(SpatialPart,fields)
 })
 emitters <- if(filename=="reference-isometric-stack.json")list(
  ProjectionEmitterParams(position = c(186,52,80),radius = 155,color = "#40BFFF",intensity = .78,parent = "tier-stack.bus"),
  ProjectionEmitterParams(position = c(108,154,68),radius = 132,color = "#795DFF",intensity = .75,parent = "tier-stack.upper")) else
  lapply(Filter(function(part)endsWith(part$id,".processor"),parts),function(part)
    ProjectionEmitterParams(position = c(67,64,39),radius = 95,color = part$outline,intensity = .7,parent = part$parent))
 light <- ProjectionLightParams(direction = c(.52,.22,1),ambient = .32,diffuse = .68,emitters = emitters,shadow = ProjectionShadowParams(opacity=.54,layer=140))
 camera <- do.call(ProjectionParams,c(fixture$camera,list(lighting=light)))
 routes <- lapply(fixture$routes,function(p)do.call(ProjectedRoute,p))
 list(scene=ProjectScene(parts,camera,routes=routes), camera=unclass(camera))
}

build <- function(name, scene) {
  hud <- if(name=="hud")hud_instruments(scene$nodes)else list(rows=scene$nodes,nodes=list())
  rows <- hud$rows
  if(name=="neon") rows <- Filter(function(row)!startsWith(row$id,"fabric.deck.") &&
   !startsWith(row$id,"health.detail") && row$id!="health",rows)
  if(name=="holographic") rows <- Filter(function(row)
   !grepl("^(ingest[.]spine|release[.]spine|review[.]lower|input[.]upper)[.]",row$id),rows)
  if(name=="isometric") rows <- Filter(function(row)
   !grepl("^(security[.]readout|compute[.]readout|gateway[.]readout|cache[.]readout|annotation[.]|layer[.]fabric[.])|[.]placard$",row$id),rows)
  satellites <- c("firewall","store","compute","logs","cache","gateway")
  if(name=="isometric") rows <- Filter(function(row)!row$id %in% satellites,rows)
  endpoint <- function(id) {
   if(name=="neon" && id=="health")return("health.detail.front")
   if(name=="isometric" && id %in% satellites)paste0("satellite.",id,".deck.top")else id
  }
  nodes <- c(lapply(rows,source_node),hud$nodes)
  metadata <- list()
  edges <- lapply(scene$edges, function(row) {
    Edge(row$id, endpoint(row$source), endpoint(row$target),
         EdgeParams = do.call(EdgeParams, row$geometry),
         EdgeStyleParams = do.call(EdgeStyleParams, row$style))
  })
  builders <- list(blocks=IsometricBlock,bundles=SignalBundle,radial=RadialInstrument)
  if (name == "neon") {
    path <- file.path(dirname(fixture_path),"reference-neon-infrastructure.json")
    fixture <- jsonlite::fromJSON(path,simplifyVector=FALSE)
    hardware <- projected_hardware(scene$components$blocks,fixture,branches=TRUE)
    scene$components$blocks <- NULL
    scene$components$bundles <- NULL
    metadata <- list(projectionCamera=hardware$camera,
     telemetry=list(uptime=list(value=.96,domain=list(0,1)),latency=list(value=12,domain=list(0,40))))
    nodes <- c(nodes,hardware$projection$nodes,infrastructure_panels(fixture)); edges <- c(edges,hardware$projection$edges)
  }
  if (name == "isometric") {
    stack <- spatial_stack("reference-isometric-stack.json")
    scene$components <- list()
    nodes <- c(nodes,stack$scene$nodes); edges <- c(edges,stack$scene$edges)
    metadata <- list(projectionCamera=stack$camera)
  }
  if (name == "holographic") {
    fabric <- spatial_stack("reference-photon-fabric.json")
    nodes <- c(nodes,fabric$scene$nodes); edges <- c(edges,fabric$scene$edges)
    metadata <- list(projectionCamera=fabric$camera)
    scene$components$blocks <- NULL
    scene$components$bundles <- NULL
  }
  for(kind in names(scene$components))for(params in scene$components[[kind]]){
    part <- do.call(builders[[kind]],params)
    nodes <- c(nodes,part$nodes); edges <- c(edges,part$edges)
  }
  Diagram(nodes, edges, id = name, title = scene$title, metadata=metadata,
          ThemeParams = ThemeParams(mode = scene$mode, font_family = "Bahnschrift,Arial,sans-serif"),
          EditorParams = EditorParams(height = 740, grid_visible = FALSE, minimap = FALSE))
}

args <- commandArgs(TRUE)
out <- if (length(args)) args[[1]] else "reference-composition"
source_arg <- grep("^--file=", commandArgs(), value = TRUE)
fixture_path <- file.path(dirname(sub("^--file=", "", source_arg[[1]])), "reference-composition.json")
source(file.path(dirname(fixture_path), "projected-equipment.R"), local = TRUE)
scenes <- jsonlite::fromJSON(fixture_path, simplifyVector = FALSE)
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
