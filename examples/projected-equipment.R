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
   if(keys[1]=="n" && index%%3==2) kind <- "power"
   bays <- c(compute=6,storage=4,network=3,power=3)[[kind]]
   proportions <- list(compute=c(.51,.53,1.15),storage=c(.57,.63,.91),
                       network=c(.65,.52,.58),power=c(.49,.51,1.11))[[kind]]
   vents <- paste(sprintf("M .08 %.1f L .92 %.1f",(1:9)/10,(1:9)/10),collapse=" ")
   panel <- SurfaceParams("side-intake","right",c(.17,.16,.66,.68),
    fill="#142539",outline=b$border,path=vents,fill_opacity=0)
   variants <- rep(kind,bays)
   if(index%%3==0 && kind!="power") variants[bays] <- "power"
   displays <- if(index%%3==0) list(
    InstrumentParams(1,"gauge",.66,color=b$border),
    InstrumentParams(2,"counter",12+index,domain=c(0,24),color=b$border),
    InstrumentParams(3,"status",text="READY",color=b$border)) else list()
   if("power" %in% variants && bays>3) displays <- c(displays,list(
    InstrumentParams(bays,"waveform",c(0,.28,.64,.45,.58,.32))))
   SpatialPart(b$id,position=base,size=c(b$width,b$width,b$height)*proportions,
    attachments=list(panel),
    material=b$top,outline=b$border,
    finish=ProjectionMaterialParams(if(kind=="network") .52 else .34,.66,tint=b$border),
    circuits=if(index%%2==0)list(CircuitParams("fabric","top",c(.10,.10,.80,.80),color=b$border))else list(),
    equipment=EquipmentParams(
     kind,bays,bay_kinds=variants,displays=displays,bay_gap=.2,bay_inset=.09,bay_depth=.09+.025*(index%%3),
     module_scale=c(1-.1*(index%%3),.94+.1*(index%%2))))
 })
 routes <- infrastructure <- banks <- list()
 for(prefix in c("c","s","n")){
  ink <- c(c="#67CEFF",s="#7BE9B4",n="#FFB56F")[[prefix]]
  group <- paste0("bank.",prefix)
  member <- which(vapply(racks,function(r)startsWith(r$id,paste0(prefix,".rack.")),logical(1)))
  if(!length(member)) next
  low <- vapply(1:2,function(i)min(vapply(racks[member],function(r)r$position[[i]],numeric(1)))-12,numeric(1))
  size <- vapply(1:2,function(i)max(vapply(racks[member],function(r)r$position[[i]]+r$size[[i]],numeric(1)))-low[i]+15,numeric(1))
  banks[[group]] <- list(low=low,size=size,ink=ink)
  infrastructure <- c(infrastructure,list(
   SpatialPart(group,kind="group",position=c(low,0)),
   SpatialPart(paste0(group,".deck"),parent=group,size=c(size,12),material="#243B51",outline=ink,
    finish=ProjectionMaterialParams(.31,.85,opacity=.96,tint=ink),
    attachments=unlist(lapply(c("front","right"),function(face)lapply(0:1,function(i)
     SurfaceParams(paste0("edge-",face,"-",i),face,c(.015,c(.20,.55)[i+1],.97,.10),fill=ink,outline=ink))),recursive=FALSE)),
   SpatialPart(paste0(group,".conduit"),parent=group,position=c(2,5,12),size=c(12,size[2]-10,10),
    material="#325171",outline=ink,finish=ProjectionMaterialParams(.55,.75,opacity=.95,tint=ink))))
  for(j in member){
   racks[[j]]$parent <- group
   racks[[j]]$position <- as.list(c(unlist(racks[[j]]$position)[1:2]-low,12))
  }
  rims <- list(front=list(c(size[1]+.7,0,8),c(size[1]+.7,size[2],8)),
               right=list(c(0,size[2]+.7,8),c(size[1],size[2]+.7,8)))
  for(face in names(rims)) routes[[length(routes)+1]] <- ProjectedRoute(paste0(group,".rim-",face),
   paste0(group,".deck.",face),paste0(group,".deck.top"),rims[[face]],parent=group,
   color=ink,end_color="#F1FAFF",width=1.6,glow=6)
  for(lane in 0:2){
   x <- 11+4*lane; z <- 15+2*lane
   routes[[length(routes)+1]] <- ProjectedRoute(paste0(group,".rail-",lane),paste0(group,".deck.top"),
    paste0(group,".conduit.front"),list(c(x,-6,z),c(x,size[2]+6,z)),color=ink,width=1.5,parent=group,glow=3.5,end_color="#D1F5FF")
  }
 }
 names_bank <- names(banks)
 for(i in seq_len(length(banks)-1))for(lane in 0:3){
  source <- names_bank[i]; target <- names_bank[i+1]
  b <- banks[[source]]; t <- banks[[target]]; offset <- 6*lane
  sy <- b$low[2]+b$size[2]*.56+offset; ey <- t$low[2]+31+offset
  mx <- (b$low[1]+b$size[1]+t$low[1])/2+offset
  routes[[length(routes)+1]] <- ProjectedRoute(paste0(source,".",target,".bridge-",lane),
   paste0(source,".conduit.front"),paste0(target,".deck.top"),
   list(c(b$low[1]+b$size[1]-15,sy,20),c(mx,sy,15),c(mx,ey,9),c(t$low[1]+16,ey,20)),
   color=b$ink,end_color=t$ink,width=1.65,glow=5)
 }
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
  ProjectionEmitterParams(c(rack$size[[1]]+16,rack$size[[2]]/2,
     rack$size[[3]]*.65),radius=102,color=rack$outline,intensity=.72,parent=rack$id))
 camera <- ProjectionParams(azimuth=38,elevation=31,layer=475,layer_step=.5,occlusion="painter",
   lighting=ProjectionLightParams(c(.6,.24,1),.31,.69,lamps,ProjectionShadowParams(opacity=.48)))
 list(projection=ProjectScene(c(infrastructure,racks),camera,routes=routes),camera=unclass(camera))
}
