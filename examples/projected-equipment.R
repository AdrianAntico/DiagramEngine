projected_equipment <- function(){
 faces <- lapply(0:4,function(i)SurfaceParams(paste0("bay",i),"front",c(.14,.09+i*.19,.72,.12),
                                             fill="#152B48",outline="#68BFCF"))
 root <- SpatialPart("projected.control",kind="group")
 base <- SpatialPart("projected.plinth",size=c(85,66,9),parent=root$id,material="#28496B")
 case <- SpatialPart("projected.cabinet",position=c(10,8,9),size=c(62,48,95),parent=root$id,
                     material="#426B94",equipment=EquipmentParams("network",5,bay_kinds=c("compute","network","storage","power","network"),
                                               waveform=c(0,.34,.19,.62,.47,.81),bay_gap=.22,recess=.09),attachments=faces[1])
 route <- ProjectedRoute("projected.control.link","projected.plinth.front","projected.cabinet.front",
                         list(c(70,-18,13),c(-10,-18,35),c(105,64,77)),color="#A8EFFF")
 ProjectScene(list(root,base,case),ProjectionParams(zoom=.76,origin=c(888,400),occlusion="opaque",layer=480),routes=list(route))
}


projected_hardware <- function(blocks,branches=FALSE){
 a <- 38*pi/180; e <- 31*pi/180
 profiles <- c(c="compute",s="storage",n="network",store="storage",security="network",
               gateway="network",events="power",cache="storage")
 hardware <- vapply(blocks,function(b)grepl("\\.rack\\.|^hardware\\.",b$id),logical(1))
 racks <- lapply(blocks[hardware],function(b){
   keys <- strsplit(b$id,".",fixed=TRUE)[[1]]
   kind <- unname(profiles[if(keys[1]=="hardware") keys[2] else keys[1]])
   if(is.na(kind)) kind <- "compute"
   index <- as.integer(tail(keys,1))
   x <- b$x+b$width*.19
   y <- b$y+b$depth*.41+b$height*.53
   base <- c(x*-sin(a)+y*cos(a)/sin(e),x*cos(a)+y*sin(a)/sin(e),0)
   bays <- if(kind=="power") 3 else 4+index%%2
   variants <- rep(kind,bays)
   if(index%%3==0 && kind!="power") variants[bays] <- "power"
   displays <- if(index%%3==0) list(
    InstrumentParams(1,"gauge",.66,color=b$border),
    InstrumentParams(2,"counter",12+index,domain=c(0,24),color=b$border),
    InstrumentParams(3,"status",text="READY",color=b$border)) else list()
   if("power" %in% variants && bays>3) displays <- c(displays,list(
    InstrumentParams(bays,"waveform",c(0,.28,.64,.45,.58,.32))))
   SpatialPart(b$id,position=base,size=c(b$width*.46,b$width*.5,b$height*.92),
    material=b$top,outline=b$border,
    finish=ProjectionMaterialParams(if(kind=="network") .52 else .34,.66,tint=b$border),
    circuits=if(index%%2==0)list(CircuitParams("fabric","top",c(.10,.10,.80,.80),color=b$border))else list(),
    equipment=EquipmentParams(
     kind,bays,bay_kinds=variants,displays=displays,bay_gap=.2,bay_inset=.09,bay_depth=.09+.025*(index%%3),
     module_scale=c(1-.1*(index%%3),.94+.1*(index%%2))))
 })
 routes <- list()
 for(rack in racks[seq.int(1,length(racks),by=3)])for(i in seq_along(c(.20,.29,.38))){
  point <- function(face,u,v) SurfaceWaypoint(rack$id,face,c(u,v))
  offset <- c(.20,.29,.38)[i]
  routes[[length(routes)+1]] <- ProjectedRoute(paste0(rack$id,".feed-",i-1),
   paste0(rack$id,".front"),paste0(rack$id,".top"),color=rack$outline,width=.85,
   surface_points=list(point("front",offset,.28),point("front",offset,1),point("top",1,offset),
    point("top",.47,offset),point("top",.47,.82),point("top",.13,.82)))
 }
 if(branches){
  points <- list()
  nodes <- list(c("input",342,317,"#35BEEC"),c("split",429,343,"#35BEEC"),
   c("transit",575,281,"#9D89F4"),c("service",614,358,"#74ECC1"),
   c("merge",755,316,"#89E3FF"),c("egress",845,226,"#89E3FF"))
  for(spec in nodes){
   id <- paste0("optic.",spec[1]); x <- as.numeric(spec[2]); y <- as.numeric(spec[3])
   p <- c(x*-sin(a)+y*cos(a)/sin(e),x*cos(a)+y*sin(a)/sin(e),0)
   points[[id]] <- p
   racks[[length(racks)+1]] <- SpatialPart(id,position=p,size=c(12,12,12),kind="junction",material=spec[4],outline=spec[4])
  }
  links <- list(c("input","split","#4FDDFF"),c("split","transit","#AA8CFF"),
   c("split","service","#74ECC1"),c("transit","merge","#AA8CFF"),
   c("service","merge","#74ECC1"),c("merge","egress","#89E3FF"))
  routes <- c(routes,lapply(links,function(spec){
   source <- paste0("optic.",spec[1]); target <- paste0("optic.",spec[2])
   ProjectedRoute(paste0(source,"-",spec[2]),source,target,list(points[[source]],points[[target]]),
                  color=spec[3],width=2.8)
  }))
 }
 lamps <- lapply(Filter(function(rack)rack$kind=="solid",racks[seq.int(2,length(racks),by=4)]),function(rack)
  ProjectionEmitterParams(c(rack$position[[1]]+rack$size[[1]]+16,rack$position[[2]]+rack$size[[2]]/2,
     rack$size[[3]]*.65),radius=102,color=rack$outline,intensity=.72))
 list(decks=blocks[!hardware],projection=ProjectScene(racks,ProjectionParams(
      azimuth=38,elevation=31,layer=475,layer_step=.5,occlusion="opaque",
      lighting=ProjectionLightParams(c(.6,.24,1),.31,.69,lamps,ProjectionShadowParams(opacity=.48))),routes=routes))
}
