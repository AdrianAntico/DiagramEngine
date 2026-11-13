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
 ProjectScene(list(root,base,case),ProjectionParams(zoom=.76,origin=c(850,412),occlusion="opaque",layer=300),routes=list(route))
}
