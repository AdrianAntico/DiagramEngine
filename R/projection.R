ProjectionEmitterParams <- function(position,radius,color="#79E7FF",intensity=1,parent=NULL){
 structure(list(position=as.list(position),radius=radius,color=color,intensity=intensity,parent=parent),class="ProjectionEmitterParams")
}
ProjectionShadowParams <- function(elevation=0,color="#07111F",opacity=.4,layer=160){
 structure(list(elevation=elevation,color=color,opacity=opacity,layer=layer),class="ProjectionShadowParams")
}
ProjectionMaterialParams <- function(reflection=.34,rim=.52,opacity=1,tint="#CCEFFF"){
 structure(list(reflection=reflection,rim=rim,opacity=opacity,tint=tint),class="ProjectionMaterialParams")
}
ProjectionLightParams <- function(direction=c(.36,.45,.82),ambient=.53,diffuse=.47,emitters=list(),shadow=NULL){
 if(!is.null(shadow)&&!inherits(shadow,"ProjectionShadowParams")) .de_fail("shadow requires ProjectionShadowParams")
 if(!is.list(emitters)||!all(vapply(emitters,inherits,logical(1),"ProjectionEmitterParams")))
  .de_fail("emitters require ProjectionEmitterParams")
 structure(list(direction=as.list(direction),ambient=ambient,diffuse=diffuse,
                emitters=lapply(emitters,unclass),shadow=if(is.null(shadow))NULL else unclass(shadow)),class="ProjectionLightParams")
}
ProjectionParams <- function(mode="isometric",azimuth=45,elevation=35.26438968,zoom=1,distance=1000,
                             origin=c(0,0),focus=c(0,0,0),occlusion="painter",layer=0,layer_step=1,lighting=NULL){
 if(!is.null(lighting)&&!inherits(lighting,"ProjectionLightParams")) .de_fail("lighting requires ProjectionLightParams")
 structure(list(mode=mode,azimuth=azimuth,elevation=elevation,zoom=zoom,distance=distance,
                origin=as.list(origin),focus=as.list(focus),occlusion=occlusion,layer=layer,layer_step=layer_step,lighting=if(is.null(lighting))NULL else unclass(lighting)),class="ProjectionParams")
}
SurfaceParams <- function(id,face,rect,label="",fill="#183453",outline="#83D5FF",label_angle=0,path="",fill_opacity=1){
 structure(list(id=id,face=face,rect=as.list(rect),label=label,fill=fill,outline=outline,label_angle=label_angle,path=path,fill_opacity=fill_opacity),
           class="SurfaceParams")
}
InstrumentParams <- function(bay,kind,values=numeric(),domain=c(0,1),text="",color="#80E8FF"){
 structure(list(bay=bay,kind=kind,values=as.list(values),domain=as.list(domain),text=text,color=color),
           class="InstrumentParams")
}
EquipmentParams <- function(kind="compute",bays=6,face="front",bay_kinds=character(),waveform=numeric(),
                            waveform_domain=c(0,1),bay_gap=.28,panel_fill="#203957",bay_inset=.12,recess=0,
                            bay_depth=0,module_scale=c(1,1),displays=list()){
 if(!is.list(displays)||!all(vapply(displays,inherits,logical(1),"InstrumentParams")))
  .de_fail("displays require InstrumentParams")
 structure(list(kind=kind,bays=bays,face=face,bay_kinds=as.list(bay_kinds),waveform=as.list(waveform),
                waveform_domain=as.list(waveform_domain),bay_gap=bay_gap,panel_fill=panel_fill,bay_inset=bay_inset,recess=recess,
                bay_depth=bay_depth,module_scale=as.list(module_scale),displays=lapply(displays,unclass)),class="EquipmentParams")
}
CircuitParams <- function(id,face,rect,branches=4,color="#57D9EC"){
 structure(list(id=id,face=face,rect=as.list(rect),branches=branches,color=color),class="CircuitParams")
}
SpatialPart <- function(id,position=c(0,0,0),size=c(80,80,80),rotation=c(0,0,0),scale=c(1,1,1),parent=NULL,
                        label="",kind="solid",material="#466E9D",outline="#78CAED",attachments=list(),
                        equipment=NULL,depth_bias=0,visibility="camera",circuits=list(),finish=NULL,surface_ports=list()){
 if(!is.list(surface_ports)||!all(vapply(surface_ports,inherits,logical(1),"SurfacePort")))
  .de_fail("surface_ports require SurfacePort")
 if(!is.null(finish)&&!inherits(finish,"ProjectionMaterialParams")) .de_fail("finish requires ProjectionMaterialParams")
 if(!is.list(circuits)||!all(vapply(circuits,inherits,logical(1),"CircuitParams")))
  .de_fail("circuits require CircuitParams")
 if(!is.null(equipment)&&!inherits(equipment,"EquipmentParams")).de_fail("equipment requires EquipmentParams")
 if(!is.list(attachments)||!all(vapply(attachments,inherits,logical(1),"SurfaceParams")))
  .de_fail("attachments require SurfaceParams")
 structure(list(id=id,position=as.list(position),size=as.list(size),rotation=as.list(rotation),scale=as.list(scale),
                parent=parent,label=label,kind=kind,material=material,outline=outline,
                attachments=lapply(attachments,unclass),equipment=if(is.null(equipment))NULL else unclass(equipment),depth_bias=depth_bias,visibility=visibility,circuits=lapply(circuits,unclass),finish=if(is.null(finish))NULL else unclass(finish),
                surface_ports=lapply(surface_ports,unclass)),class="SpatialPart")
}
SurfacePort <- function(id,face,uv,color="#79E7FF"){
 structure(list(id=id,face=face,uv=as.list(uv),color=color),class="SurfacePort")
}
SurfaceWaypoint <- function(part,face,uv){
 structure(list(part=part,face=face,uv=as.list(uv)),class="SurfaceWaypoint")
}
ProjectedRoute <- function(id,source,target,points=list(),color="#71E5FF",width=2,parent=NULL,surface_points=list(),glow=0,end_color=NULL){
 if(!is.list(surface_points)||!all(vapply(surface_points,inherits,logical(1),"SurfaceWaypoint")))
  .de_fail("surface_points require SurfaceWaypoint")
 structure(list(id=id,source=source,target=target,points=lapply(points,as.list),color=color,width=width,parent=parent,surface_points=lapply(surface_points,unclass),glow=glow,end_color=end_color),class="ProjectedRoute")
}
ProjectScene <- function(parts,projection=ProjectionParams(),document=NULL,node="node",timeout=60,routes=NULL){
 if(!is.null(routes)&&(!is.list(routes)||!all(vapply(routes,inherits,logical(1),"ProjectedRoute"))))
  .de_fail("routes require ProjectedRoute")
 if(!is.list(parts)||!all(vapply(parts,inherits,logical(1),"SpatialPart"))||!inherits(projection,"ProjectionParams"))
  .de_fail("ProjectScene requires SpatialPart and ProjectionParams")
 request <- list(operation="projectScene",parts=lapply(parts,unclass),camera=unclass(projection),
                 document=if(is.null(document))NULL else Open(document),
                 routes=if(is.null(routes))NULL else lapply(routes,unclass))
 result <- .de_kernel(request,node,timeout)
 if(is.null(document))result else Open(result)
}
