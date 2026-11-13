# The shared kernel returns ordinary nodes and edges for direct use in Diagram.
PolarPlacement <- function(node,radius,angle,tangent=FALSE){
 structure(list(node=node,radius=radius,angle=angle,tangent=tangent),class="PolarPlacement")
}
PolarScaleParams <- function(id,radius,start=0,sweep=360,divisions=60,major_every=5,tick_length=.04,
                             color="#A2D9C9",labels=character(),label_radius=.87,font_size=10,arc=TRUE,arc_caption=""){
 structure(list(id=id,radius=radius,start=start,sweep=sweep,divisions=divisions,major_every=major_every,
  tick_length=tick_length,color=color,labels=as.list(labels),label_radius=label_radius,font_size=font_size,arc=arc,arc_caption=arc_caption),
  class="PolarScaleParams")
}
PolarReadingParams <- function(id,value,radius,thickness=.04,start=-120,sweep=240,domain=c(0,1),color="#75DBC1",caption=""){
 structure(list(id=id,value=value,radius=radius,thickness=thickness,start=start,sweep=sweep,domain=as.list(domain),
  color=color,caption=caption),class="PolarReadingParams")
}
RadialInstrument <- function(id,x,y,diameter=360,segments=24,rings=3,gap=2,start=0,inner=.35,
                             colors=c('#3D897F','#72BBA9','#ADDCC9'),border='#427970',
                             glow=0,z_index=0,node='node',timeout=60,scales=list(),readings=list(),placements=list()){
 typed <- function(values,type){
  if(!is.list(values)||!all(vapply(values,inherits,logical(1),type))) .de_fail(paste("Expected",type))
  lapply(values,unclass)
 }
 .de_kernel(list(operation='radialInstrument',id=id,x=x,y=y,diameter=diameter,segments=segments,
                 rings=rings,gap=gap,start=start,inner=inner,colors=as.list(colors),border=border,
                 glow=glow,z_index=z_index,scales=typed(scales,"PolarScaleParams"),
                 readings=typed(readings,"PolarReadingParams"),placements=typed(placements,"PolarPlacement")),node,timeout)
}
IsometricBlock <- function(id,x,y,width=180,depth=84,height=64,label='',top='#416997',left='#234469',
                           right='#172F52',border='#7ACDFF',glow=6,z_index=0,slots=0,detail='plain',tiers=1,bevel=0,grouped=FALSE,node='node',timeout=60){
 .de_kernel(list(operation='isometricBlock',id=id,x=x,y=y,width=width,depth=depth,height=height,label=label,
                 top=top,left=left,right=right,border=border,glow=glow,z_index=z_index,slots=slots,detail=detail,tiers=tiers,bevel=bevel,grouped=grouped),node,timeout)
}
SignalBundle <- function(id,source,target,waypoints,colors=c('#50DEFF','#B587FF'),spacing=6,
                         width=2,glow=7,z_index=0,node='node',timeout=60){
 .de_kernel(list(operation='signalBundle',id=id,source=source,target=target,waypoints=lapply(waypoints,as.list),
                 colors=as.list(colors),spacing=spacing,width=width,glow=glow,z_index=z_index),node,timeout)
}
