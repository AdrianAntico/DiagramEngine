library(DiagramEngine)
args <- commandArgs(TRUE)
out <- if (length(args)) args[[1]] else "projected-overlap"
dir.create(out, recursive=TRUE,showWarnings=FALSE)
parts <- list(
 SpatialPart("rack",size=c(10,200,160),material="#264E7E",equipment=EquipmentParams(kind = "compute",bays = 5),
  attachments=list(SurfaceParams(id = "channel",face = "front",rect = c(.1,.89,.8,.07),path="M 0 .8 L .2 .8 L .35 .2 L 1 .2",fill_opacity=0))),
 SpatialPart("gateway",position=c(26,75,38),size=c(16,110,63),material="#7160A3",equipment=EquipmentParams(kind = "power",bays = 2)))
scene <- ProjectScene(parts,ProjectionParams(azimuth=0,elevation=0,zoom=2,origin=c(90,420),occlusion="opaque"))
doc <- Diagram(scene$nodes,scene$edges,id="projected-overlap",title="Projected rack and gateway")
Save(doc,file.path(out,"overlap.json"))
stopifnot(isTRUE(all.equal(Open(file.path(out,"overlap.json")),doc,tolerance=0)))
a <- new.env()
eval(parse(text=Code(doc,language="r")),a)
stopifnot(isTRUE(all.equal(a$diagram,doc,tolerance=0)))
Export(doc,file.path(out,"overlap.html"))
Export(doc,file.path(out,"overlap.pptx"))
