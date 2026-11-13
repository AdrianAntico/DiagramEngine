ProjectionParams <- function(mode="isometric",azimuth=45,elevation=35.26438968,zoom=1,distance=1000,
                             origin=c(0,0),focus=c(0,0,0),occlusion="painter",layer=0){
 structure(list(mode=mode,azimuth=azimuth,elevation=elevation,zoom=zoom,distance=distance,
                origin=as.list(origin),focus=as.list(focus),occlusion=occlusion,layer=layer),class="ProjectionParams")
}
SurfaceParams <- function(id,face,rect,label="",fill="#183453",outline="#83D5FF",label_angle=0,path="",fill_opacity=1){
 structure(list(id=id,face=face,rect=as.list(rect),label=label,fill=fill,outline=outline,label_angle=label_angle,path=path,fill_opacity=fill_opacity),
           class="SurfaceParams")
}
EquipmentParams <- function(kind="compute",bays=6,face="front",bay_kinds=character(),waveform=numeric(),
                            waveform_domain=c(0,1),bay_gap=.28,panel_fill="#203957",bay_inset=.12,recess=0){
 structure(list(kind=kind,bays=bays,face=face,bay_kinds=as.list(bay_kinds),waveform=as.list(waveform),
                waveform_domain=as.list(waveform_domain),bay_gap=bay_gap,panel_fill=panel_fill,bay_inset=bay_inset,recess=recess),class="EquipmentParams")
}
SpatialPart <- function(id,position=c(0,0,0),size=c(80,80,80),rotation=c(0,0,0),scale=c(1,1,1),parent=NULL,
                        label="",kind="solid",material="#466E9D",outline="#78CAED",attachments=list(),
                        equipment=NULL,depth_bias=0,visibility="camera"){
 if(!is.null(equipment)&&!inherits(equipment,"EquipmentParams")).de_fail("equipment requires EquipmentParams")
 if(!is.list(attachments)||!all(vapply(attachments,inherits,logical(1),"SurfaceParams")))
  .de_fail("attachments require SurfaceParams")
 structure(list(id=id,position=as.list(position),size=as.list(size),rotation=as.list(rotation),scale=as.list(scale),
                parent=parent,label=label,kind=kind,material=material,outline=outline,
                attachments=lapply(attachments,unclass),equipment=if(is.null(equipment))NULL else unclass(equipment),depth_bias=depth_bias,visibility=visibility),class="SpatialPart")
}
ProjectedRoute <- function(id,source,target,points,color="#71E5FF",width=2,parent=NULL){
 structure(list(id=id,source=source,target=target,points=lapply(points,as.list),color=color,width=width,parent=parent),class="ProjectedRoute")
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
