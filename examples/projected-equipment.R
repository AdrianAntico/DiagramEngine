projected_equipment <- function(){
 faces <- lapply(0:4,function(i)SurfaceParams(id = paste0("bay",i),face = "front",rect = c(.14,.09+i*.19,.72,.12),
                                             fill="#152B48",outline="#68BFCF"))
 root <- SpatialPart("projected.control",kind="group")
 base <- SpatialPart("projected.plinth",size=c(85,66,9),parent=root$id,material="#28496B")
 case <- SpatialPart("projected.cabinet",position=c(10,8,9),size=c(62,48,95),parent=root$id,
                     material="#426B94",equipment=EquipmentParams(kind = "network",bays = 5,bay_kinds=c("compute","network","storage","power","network"),
                                               waveform=c(0,.34,.19,.62,.47,.81),bay_gap=.22,recess=.09),attachments=faces[1])
 route <- ProjectedRoute("projected.control.link","projected.plinth.front","projected.cabinet.front",
                         list(c(70,-18,13),c(-10,-18,35),c(105,64,77)),color="#A8EFFF")
 ProjectScene(list(root,base,case),ProjectionParams(zoom=.76,origin=c(888,400),occlusion="opaque",layer=480),routes=list(route))
}


infrastructure_panels <- function(fixture){
 lapply(fixture$cloud_services,function(spec)
  Node(paste0("cloud.service.",spec[[1]]),spec[[2]],
   NodeParams=NodeParams(x=spec[[3]],y=spec[[4]],width=55,height=30,z_index=128),
   NodeStyleParams=NodeStyleParams(fill="#173147",border_color=spec[[5]],color=spec[[5]],
    font_size=8,shadow=FALSE)))
}

telemetry_fascia <- function(position){
 details <- list(
  SurfaceParams(id = "screen",face = "front",rect = c(.035,.07,.93,.86),fill="#0A2436",outline="#54C6DD"),
  SurfaceParams(id = "heading",face = "front",rect = c(.10,.75,.80,.17),label="SYSTEM HEALTH",fill="#133749",outline="#58B7C9"),
  SurfaceParams(id = "status",face = "front",rect = c(.11,.09,.79,.13),label="INGRESS ONLINE",fill="#16473F",outline="#58BBA8"))
 arc <- function(fraction){
  i <- 0:24
  angle <- (150+i*240*fraction/24)*pi/180
  paste(sprintf("%s %.6f %.6f",ifelse(i==0,"M","L"),.5+.44*cos(angle),.5-.44*sin(angle)),collapse=" ")
 }
 for(spec in list(list("uptime",.12,.96,"96%","#77F7B8"),list("latency",.56,12/40,"12 ms","#73DBFF"))){
  key <- spec[[1]]; x <- spec[[2]]; color <- spec[[5]]
  rect <- c(x,.28,.32,.41)
  details <- c(details,list(
   SurfaceParams(id = paste0(key,".track"),face = "front",rect = rect,outline="#37627A",fill_opacity=0,
    path=arc(1)),
   SurfaceParams(id = paste0(key,".gauge"),face = "front",rect = rect,outline=color,fill_opacity=0,path=arc(spec[[3]])),
   SurfaceParams(id = paste0(key,".readout"),face = "front",rect = c(x,.31,.32,.25),label=spec[[4]],fill="#0A2436",outline="#0A2436",fill_opacity=0)))
 }
 for(i in 0:2){
  color <- c("#63FFD2","#75D6FF","#FFBF78")[i+1]
  details[[length(details)+1]] <- SurfaceParams(id = paste0("led-",i),face = "right",rect = c(.18+i*.23,.21,.12,.15),fill=color,outline=color)
 }
 SpatialPart("health.detail",position=position,size=c(12,222,128),rotation=c(0,-12,17),
  material="#19465A",outline="#7CEAF0",attachments=details,
  surface_ports=lapply(0:2,function(i)SurfacePort(paste0("input-",i),"right",c(c(.2,.5,.8)[i+1],.71),"#64DDF4")),
  finish=ProjectionMaterialParams(reflection = .58,rim = .88,tint="#77DDEB"))
}

projected_hardware <- function(blocks,fixture,branches=FALSE){
 a <- 38*pi/180; e <- 31*pi/180
 view_origin <- c(510,325)
 focus <- c(round(view_origin[1]*-sin(a)+view_origin[2]*cos(a)/sin(e),9),
            round(view_origin[1]*cos(a)+view_origin[2]*sin(a)/sin(e),9),0)
 distance <- 2800
 floor_point <- function(x,y,height=0){
  # Intersect the camera ray with the specified world elevation.
  dx <- x-view_origin[1]; dy <- y-view_origin[2]
  depth <- (height+dy*cos(e))/(sin(e)+dy*cos(e)/distance)
  ratio <- 1-depth/distance
  along <- dy*ratio*sin(e)+depth*cos(e)
  # Stabilize derived artwork coordinates across host math libraries.
  c(round(focus[1]-dx*ratio*sin(a)+along*cos(a),9),
    round(focus[2]+dx*ratio*cos(a)+along*sin(a),9),height)
 }
 yaw_point <- function(x,y,angle){
  a <- angle*pi/180
  c(round(x*cos(a)-y*sin(a),9),round(x*sin(a)+y*cos(a),9))
 }
 bank_point <- function(bank,point){
  bank$origin+c(yaw_point(point[1],point[2],bank$angle),point[3])
 }
 plans <- fixture$banks
 plans_by_id <- setNames(plans,vapply(plans,function(plan)plan$id,character(1)))
 hardware <- vapply(blocks,function(b)grepl("[.]rack[.]",b$id),logical(1))
 racks <- lapply(blocks[hardware],function(b){
   keys <- strsplit(b$id,".",fixed=TRUE)[[1]]
   plan <- plans_by_id[[keys[1]]]
   kind <- plan$rack_kind
   index <- as.integer(tail(keys,1))
   base <- c(unlist(plan$positions[[index+1]]),21)
   if(keys[1]=="n" && index%%3==2) kind <- "power"
   bays <- c(compute=6,storage=4,network=3,power=3)[[kind]]
   proportions <- list(compute=c(.63,.62,1.55),storage=c(.67,.64,1.18),
                       network=c(.73,.73,.65),power=c(.59,.68,1.59))[[kind]]
   vents <- paste(sprintf("M .08 %.1f L .92 %.1f",(1:9)/10,(1:9)/10),collapse=" ")
   panel <- SurfaceParams(id = "side-intake",face = "right",rect = c(.17,.16,.66,.68),
    fill="#142539",outline=b$border,path=vents,fill_opacity=0)
   variants <- rep(kind,bays)
   if(index%%3==0 && kind!="power") variants[bays] <- "power"
   displays <- if(index%%3==0) list(
    InstrumentParams(bay = 1,kind = "gauge",values = .66,color=b$border),
    InstrumentParams(bay = 2,kind = "counter",values = 12+index,domain=c(0,24),color=b$border),
    InstrumentParams(bay = 3,kind = "status",text="READY",color=b$border)) else list()
   if("power" %in% variants && bays>3) displays <- c(displays,list(
    InstrumentParams(bay = bays,kind = "waveform",values = c(0,.28,.64,.45,.58,.32))))
   rotation <- c(0,0,0)
   if(keys[1]=="n" && index==3){
    rotation <- c(-11,9,-14)
    base <- c(base[1]-4,base[2]+5,35)
   }
   SpatialPart(b$id,position=base,size=c(b$width,b$width,b$height)*proportions,rotation=rotation,
    attachments=list(panel),
    material=b$top,outline=b$border,
    finish=ProjectionMaterialParams(reflection = if(kind=="network") .52 else .34,rim = .66,tint=b$border),
    circuits=if(index%%2==0)list(CircuitParams(id = "fabric",face = "top",rect = c(.10,.10,.80,.80),color=b$border))else list(),
    equipment=EquipmentParams(
     kind = kind,bays = bays,bay_kinds=variants,displays=displays,bay_gap=.2,bay_inset=.09,bay_depth=.09+.025*(index%%3),
     module_scale=c(1-.1*(index%%3),.94+.1*(index%%2))))
 })
 routes <- banks <- list()
 infrastructure <- list(telemetry_fascia(floor_point(50,574)))
 for(plan in plans){
  prefix <- plan$id; ink <- plan$color; size <- unlist(plan$size)
  group <- paste0("bank.",prefix)
  member <- which(vapply(racks,function(r)startsWith(r$id,paste0(prefix,".rack.")),logical(1)))
  angle <- plan$yaw
  center <- floor_point(plan$center[[1]],plan$center[[2]],plan$elevation)
  origin <- center-c(yaw_point(size[1]/2,size[2]/2,angle),0)
  banks[[group]] <- list(origin=origin,angle=angle,size=size,ink=ink)
  infrastructure <- c(infrastructure,list(
   SpatialPart(group,kind="group",position=origin,rotation=c(0,0,angle)),
   SpatialPart(paste0(group,".foundation"),parent=group,position=c(-7,-7,0),size=c(size+14,6),
    material="#132737",outline=ink,finish=ProjectionMaterialParams(reflection = .25,rim = .61,tint=ink)),
   SpatialPart(paste0(group,".riser"),parent=group,position=c(4,4,6),size=c(size-8,4),
    material="#102334",outline="#355464"),
   SpatialPart(paste0(group,".deck"),parent=group,position=c(0,0,10),size=c(size,11),material=plan$material,outline=ink,
    finish=ProjectionMaterialParams(reflection = .33,rim = .89,tint=ink),
    attachments=unlist(lapply(c("front","right"),function(face)lapply(0:1,function(i)
     SurfaceParams(id = paste0("edge-",face,"-",i),face = face,rect = c(.015,c(.20,.55)[i+1],.97,.10),fill=ink,outline=ink))),recursive=FALSE),
    surface_ports=if(prefix!="c")lapply(0:3,function(i)SurfacePort(paste0("receive-",i),"top",c((15+6*i)/size[1],3/size[2]),ink))else list()),
   SpatialPart(paste0(group,".conduit"),parent=group,position=c(2,5,21),size=c(12,size[2]-10,10),
    material="#325171",outline=ink,finish=ProjectionMaterialParams(reflection = .55,rim = .75,opacity=.95,tint=ink))))
  for(j in member) racks[[j]]$parent <- group
  rims <- list(front=list(c(size[1]+.7,0,17),c(size[1]+.7,size[2],17)),
               right=list(c(0,size[2]+.7,17),c(size[1],size[2]+.7,17)))
  for(face in names(rims)) routes[[length(routes)+1]] <- ProjectedRoute(paste0(group,".rim-",face),
   paste0(group,".deck.",face),paste0(group,".deck.top"),rims[[face]],parent=group,
   color=ink,end_color="#F1FAFF",width=1.6,glow=6)
  infrastructure[[length(infrastructure)+1]] <- SpatialPart(paste0(group,".distribution"),parent=group,
   position=c(size[1]-43,size[2]+12,8),size=c(36,19,14),material="#203247",outline=ink,
   finish=ProjectionMaterialParams(reflection = .52,rim = .86,tint=ink),
   circuits=list(CircuitParams(id = "terminals",face = "top",rect = c(.08,.12,.84,.76),branches=3,color=ink)),
   surface_ports=lapply(0:5,function(i)SurfacePort(paste0("lane-",i),"top",c(.23+.27*(i%%3),.26+.48*(i%/%3)),ink)))
  for(lane in 0:2){
   offset <- 8+7*lane; z <- 8+lane
   routes[[length(routes)+1]] <- ProjectedRoute(paste0(group,".rail-",lane),paste0(group,".deck.top"),
    paste0(group,".conduit.front"),
    list(c(20,4,24),c(20,-offset,z),c(size[1]+offset,-offset,z),
         c(size[1]+offset,size[2]+offset,z),c(size[1]-24,size[2]+offset,z),
         c(size[1]-24,size[2]+21,21)),
    color=ink,width=2.2,parent=group,glow=5,end_color="#B2F6FF")
  }
 }
 infrastructure[[length(infrastructure)+1]] <- SpatialPart("bank.n.console-mount",parent="bank.n",
  position=c(89,108,21),size=c(29,38,14),material="#3C3941",outline="#C28C61")
 for(beacon in fixture$beacons){
  parent <- paste0("bank.",beacon[[1]])
  id <- paste0(parent,".indicator.",beacon[[2]])
  position <- unlist(beacon[[3]]); ink <- beacon[[4]]
  infrastructure <- c(infrastructure,list(
   SpatialPart(id,kind="group",parent=parent,position=c(position,21)),
   SpatialPart(paste0(id,".socket"),parent=id,size=c(28,28,10),material="#243343",outline=ink,
    finish=ProjectionMaterialParams(reflection = .45,rim = .8,tint=ink)),
   SpatialPart(paste0(id,".core"),parent=id,position=c(7,7,10),size=c(14,14,25),material=ink,outline="#CFFAFE",
    finish=ProjectionMaterialParams(reflection = .57,rim = .88,opacity=.75,tint=ink)),
   SpatialPart(paste0(id,".sleeve"),parent=id,position=c(4,4,10),size=c(20,20,30),material=ink,outline=ink,
    finish=ProjectionMaterialParams(reflection = .38,rim = .75,opacity=.31,tint=ink))))
 }
 names_bank <- names(banks)
 for(i in seq_len(length(banks)-1))for(lane in 0:3){
  source <- names_bank[i]; target <- names_bank[i+1]
  b <- banks[[source]]; t <- banks[[target]]; offset <- 6*lane
  id <- paste0(source,".",target,".bridge-",lane)
  out <- bank_point(b,c(b$size[1]-23,b$size[2]+15+offset,20))
  input <- bank_point(t,c(15+offset,3,20))
  mx <- (out[1]+input[1])/2+offset
  routes[[length(routes)+1]] <- ProjectedRoute(id,paste0(source,".distribution.lane-",lane),paste0(target,".deck.receive-",lane),
   list(c(mx,out[2],15),c(mx,input[2],9)),
   color=b$ink,end_color=t$ink,width=1.65,glow=5)
 }
 for(uplink in fixture$uplinks){
  bank <- paste0("bank.",uplink$bank)
  b <- banks[[bank]]
  terminal <- paste0("uplink.",uplink$id)
  tx <- uplink$target[[1]]; ty <- uplink$target[[2]]
  for(i in seq_along(uplink$lanes)){
   lane <- i-1; offset <- (lane-1)*7; ink <- uplink$lanes[[i]]
   endpoint <- paste0(terminal,".port-",lane)
   target <- floor_point(tx+offset,ty,31)
   infrastructure[[length(infrastructure)+1]] <- SpatialPart(endpoint,kind="junction",
    position=target,size=c(5,5,5),material=ink,outline=ink)
   elbows <- lapply(uplink$elbows,function(p)floor_point(p[[1]]+offset,p[[2]]+offset,12))
   routes[[length(routes)+1]] <- ProjectedRoute(paste0(terminal,".lane-",lane),
    paste0(bank,".distribution.lane-",lane+3),endpoint,c(elbows,list(target)),
    color=ink,width=2.25,glow=5.5)
  }
 }
 for(i in seq_along(c("#5CEEFF","#79D9FF","#D17EFF"))){
  lane <- i-1
  points <- lapply(list(c(230,371),c(169,399),c(187,444),c(257,486)),
   function(p)floor_point(p[1],p[2]+lane*7,5))
  routes[[length(routes)+1]] <- ProjectedRoute(paste0("health.cable-",lane),paste0("bank.c.distribution.lane-",lane),
   paste0("health.detail.input-",lane),points,color=c("#5CEEFF","#79D9FF","#D17EFF")[i],width=2.2,glow=5.5)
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
   p <- floor_point(x,y)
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
  ProjectionEmitterParams(position = c(rack$size[[1]]+16,rack$size[[2]]/2,
     rack$size[[3]]*.65),radius=102,color=rack$outline,intensity=.72,parent=rack$id))
 lamps <- c(lamps,lapply(plans,function(plan)ProjectionEmitterParams(
  position = c(plan$size[[1]]-32,plan$size[[2]]+13,26),radius=145,color=plan$color,intensity=.84,
  parent=paste0("bank.",plan$id))))
 lamps <- c(lamps,list(
  ProjectionEmitterParams(position = c(40,110,85),radius = 180,color = "#46F5F3",intensity = .91,parent = "health.detail"),
  ProjectionEmitterParams(position = c(96,89,105),radius = 159,color = "#58E8FF",intensity = .86,parent = "bank.c"),
  ProjectionEmitterParams(position = c(130,145,80),radius = 155,color = "#70FFAC",intensity = .87,parent = "bank.s"),
  ProjectionEmitterParams(position = c(95,136,88),radius = 141,color = "#FFC276",intensity = .86,parent = "bank.n")))
 camera <- ProjectionParams(mode="perspective",azimuth=38,elevation=31,origin=view_origin,
   focus=focus,distance=distance,layer=475,layer_step=.5,occlusion="opaque",
   lighting=ProjectionLightParams(direction = c(.6,.24,1),ambient = .31,diffuse = .69,emitters = lamps,shadow = ProjectionShadowParams(opacity=.48)))
 list(projection=ProjectScene(c(infrastructure,racks),camera,routes=routes),camera=unclass(camera))
}
