# Native DrawingML export: the same canonical document and shared OPC template as Python.
.de_picture_size <- function(data, kind) {
 n <- length(data)
 uint <- function(pos,size)sum(as.integer(data[pos+seq_len(size)-1L])*256^rev(seq_len(size)-1L))
 if(kind=="png") {
  signature <- as.raw(c(137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82))
  if(n>=33L&&identical(data[1:16],signature)) {
   size <- c(uint(17L,4L),uint(21L,4L))
   if(all(size>0&size<2^31))return(size)
  }
 } else if(n>=2L&&identical(data[1:2],as.raw(c(255,216)))) {
  pos <- 3L
  frames <- c(192:195,197:199,201:203,205:207)
  while(pos<=n&&data[pos]==as.raw(255)) {
   while(pos<=n&&data[pos]==as.raw(255))pos <- pos+1L
   if(pos>n)break
   marker <- as.integer(data[pos]);pos <- pos+1L
   if(marker %in% c(0,217,218))break
   if(marker==1L||marker %in% 208:215)next
   if(pos+1L>n)break
   length_field <- uint(pos,2L)
   if(length_field<2L||pos+length_field-1L>n)break
   if(marker %in% frames) {
    if(length_field>=8L) {
     size <- c(uint(pos+5L,2L),uint(pos+3L,2L))
     if(all(size>0))return(size)
    }
    break
   }
   pos <- pos+length_field
  }
 }
 .de_fail("PowerPoint image needs readable PNG/JPEG pixel dimensions")
}

.de_picture_placement <- function(data, kind, fit, x, y, width, height) {
 size <- .de_picture_size(data,kind)
 target <- c(width,height)
 if(fit=="contain") {
  displayed <- size*min(target/size)
  return(list(box=c(c(x,y)+(target-displayed)/2,displayed),crop=""))
 }
 crop <- round((1-target/(size*max(target/size)))*50000)
 if(any(crop>=50000)).de_fail("PowerPoint image crop exceeds native percentage precision")
 attrs <- paste0(if(crop[1])sprintf(' l="%.0f" r="%.0f"',crop[1],crop[1]) else "",
                 if(crop[2])sprintf(' t="%.0f" b="%.0f"',crop[2],crop[2]) else "")
 list(box=c(x,y,width,height),crop=if(nzchar(attrs))paste0('<a:srcRect',attrs,'/>') else "")
}

.de_pptx_stencils <- local({
 catalog <- NULL
 function(){
  if(is.null(catalog))catalog <<- jsonlite::fromJSON(system.file("pptx/stencils.json",package="DiagramEngine",mustWork=TRUE),simplifyVector=FALSE)
  catalog
 }
})
.de_polygon_site <- function(vertices,side,offset=.5){
 horizontal <- side %in% c('left','right'); low <- side %in% c('left','top')
 cross <- if(horizontal)1L else 2L; along <- 3L-cross
 hits <- numeric()
 for(i in seq_along(vertices)){
  a <- unlist(vertices[[i]]); b <- unlist(vertices[[if(i==length(vertices))1L else i+1L]])
  u <- a[along]; v <- b[along]
  if(min(u,v)<=offset&&max(u,v)>=offset)hits <- c(hits,if(u==v)c(a[cross],b[cross]) else a[cross]+(b[cross]-a[cross])*(offset-u)/(v-u))
 }
 point <- if(length(hits)){if(low)min(hits) else max(hits)}else if(low)0 else 1
 if(horizontal)c(point,offset) else c(offset,point)
}
.de_sector_path <- function(g){
 start <- g$sector_start; sweep <- g$sector_sweep; inner <- g$sector_inner
 pt <- function(x,y)sprintf('<a:pt x="%.0f" y="%.0f"/>',round(x*100000),round(y*100000))
 arc <- function(r,begin,delta,first){
  count <- ceiling(abs(delta)/90); step <- delta*pi/(180*count)
  point <- function(a)c(.5+r*cos(a),.5+r*sin(a))
  a <- begin*pi/180; p <- point(a)
  out <- c(paste0('<a:',first,'>',pt(p[1],p[2]),'</a:',first,'>'),vapply(seq_len(count)-1L,function(i){
   a <- begin*pi/180+i*step; b <- a+step; k <- 4/3*tan(step/4)*r
   p <- point(a); q <- point(b)
   paste0('<a:cubicBezTo>',pt(p[1]-k*sin(a),p[2]+k*cos(a)),pt(q[1]+k*sin(b),q[2]-k*cos(b)),pt(q[1],q[2]),'</a:cubicBezTo>')
  },character(1)))
  paste0(out,collapse='')
 }
 path <- arc(.5,start,sweep,'moveTo')
 if(inner>0)path <- paste0(path,if(sweep==360)'<a:close/>',arc(inner/2,start+sweep,-sweep,if(sweep==360)'moveTo' else 'lnTo'))
 else if(sweep!=360)path <- paste0(path,'<a:lnTo><a:pt x="50000" y="50000"/></a:lnTo>')
 paste0(path,'<a:close/>')
}
.de_editable_path <- function(value){
 words <- strsplit(trimws(value),"[[:space:]]+")[[1]]; i <- 1L; out <- character()
 while(i<=length(words)){
  command <- words[[i]]; i <- i+1L
  if(command=="Z"){out <- c(out,"<a:close/>");next}
  tag <- switch(command,M="moveTo",L="lnTo",C="cubicBezTo")
  count <- if(command=="C")6L else 2L
  coords <- round(as.numeric(words[seq.int(i,length.out=count)])*100000)
  points <- sprintf('<a:pt x="%.0f" y="%.0f"/>',coords[seq(1L,count,2L)],coords[seq(2L,count,2L)])
  out <- c(out,paste0("<a:",tag,">",paste0(points,collapse=""),"</a:",tag,">"))
  i <- i+count
 }
 paste0(out,collapse="")
}
.de_custom_geometry <- function(vertices,ports,outline,geometry_guides=character(),
                                 text_rect=c("l","t","r","b"),normalized=TRUE,detail="",site_at=NULL){
 if(is.null(site_at))site_at <- function(side,offset=.5).de_polygon_site(vertices,side,offset)
 angles <- c(top=16200000,left=10800000,bottom=5400000,right=0)
 positions <- lapply(names(angles),site_at)
 if(length(ports)){
  sides <- vapply(ports,function(p)p$side,character(1))
  positions <- c(positions,lapply(ports,function(p)site_at(p$side,p$offset)))
  angles <- c(angles,angles[sides])
 }
 indices <- seq_along(positions)-1L
 guides <- vapply(indices,function(i){
  p <- positions[[i+1L]]
  sprintf('<a:gd name="cx%d" fmla="*/ w %.0f 100000"/><a:gd name="cy%d" fmla="*/ h %.0f 100000"/>',i,round(p[1]*100000),i,round(p[2]*100000))
 },character(1))
 sites <- sprintf('<a:cxn ang="%.0f"><a:pos x="cx%d" y="cy%d"/></a:cxn>',angles,indices,indices)
 shape_guides <- sprintf('<a:gd name="%s" fmla="%s"/>',names(geometry_guides),geometry_guides)
 text <- sprintf('<a:rect l="%s" t="%s" r="%s" b="%s"/>',text_rect[1],text_rect[2],text_rect[3],text_rect[4])
 path_size <- if(normalized)' w="100000" h="100000"' else ''
 detail_path <- if(nzchar(detail))paste0('<a:path',path_size,' fill="none">',detail,'</a:path>') else ''
 paste0('<a:custGeom><a:avLst/><a:gdLst>',paste0(c(shape_guides,guides),collapse=''),'</a:gdLst><a:ahLst/><a:cxnLst>',paste0(sites,collapse=''),
  '</a:cxnLst>',text,'<a:pathLst><a:path',path_size,'>',outline,'</a:path>',detail_path,'</a:pathLst></a:custGeom>')
}
.de_polygon_geometry <- function(vertices,sector=NULL,path=NULL,ports=list()){
 if(!is.null(path))return(.de_custom_geometry(list(),ports,.de_editable_path(path)))
 if(!is.null(sector))return(.de_custom_geometry(list(),ports,.de_sector_path(sector)))
 points <- vapply(vertices,function(v)sprintf('<a:pt x="%.0f" y="%.0f"/>',round(v[[1]]*100000),round(v[[2]]*100000)),character(1))
 outline <- paste0('<a:moveTo>',points[1],'</a:moveTo>',paste0('<a:lnTo>',points[-1],'</a:lnTo>',collapse=''),'<a:close/>')
 .de_custom_geometry(vertices,ports,outline)
}
.de_roundrect_geometry <- function(adjustment,ports){
 if(!adjustment)return(.de_polygon_geometry(list(c(0,0),c(1,0),c(1,1),c(0,1)),ports=ports))
 # Match the preset radius and text frame, with sites on declared box sides.
 guides <- c(cornerRadius=sprintf("*/ ss %.0f 100000",adjustment),
             cornerRight="+- r 0 cornerRadius",cornerBottom="+- b 0 cornerRadius",
             textInset="*/ cornerRadius 29289 100000",
             textRight="+- r 0 textInset",textBottom="+- b 0 textInset")
 arc <- function(angle)sprintf('<a:arcTo wR="cornerRadius" hR="cornerRadius" stAng="%.0f" swAng="5400000"/>',angle)
 line <- function(x,y)sprintf('<a:lnTo><a:pt x="%s" y="%s"/></a:lnTo>',x,y)
 outline <- paste0('<a:moveTo><a:pt x="l" y="cornerRadius"/></a:moveTo>',
                   arc(10800000),line("cornerRight","t"),arc(16200000),line("r","cornerBottom"),
                   arc(0),line("cornerRadius","b"),arc(5400000),'<a:close/>')
 .de_custom_geometry(list(),ports,outline,geometry_guides=guides,
                      text_rect=c("textInset","textInset","textRight","textBottom"),normalized=FALSE)
}
.de_database_geometry <- function(ports){
 # Keep the native browser silhouette and its fractional bounds anchors.
 outline <- .de_editable_path('M 0 .18 C 0 -.06 1 -.06 1 .18 L 1 .82 C 1 1.06 0 1.06 0 .82 Z')
 rim <- .de_editable_path('M 0 .18 C 0 .42 1 .42 1 .18')
 .de_custom_geometry(list(),ports,outline,detail=rim)
}
.de_ellipse_site <- function(side,offset=.5){
 cross <- .5+(if(side %in% c('left','top')) -1 else 1)*sqrt(offset*(1-offset))
 if(side %in% c('left','right'))c(cross,offset) else c(offset,cross)
}
.de_ellipse_geometry <- function(ports){
 guides <- c(textLeft="*/ w 14645 100000",textRight="+- r 0 textLeft",
             textTop="*/ h 14645 100000",textBottom="+- b 0 textTop")
 outline <- paste0('<a:moveTo><a:pt x="l" y="vc"/></a:moveTo>',
                  '<a:arcTo wR="wd2" hR="hd2" stAng="10800000" swAng="10800000"/>',
                  '<a:arcTo wR="wd2" hR="hd2" stAng="0" swAng="10800000"/><a:close/>')
 .de_custom_geometry(list(),ports,outline,geometry_guides=guides,
                     text_rect=c("textLeft","textTop","textRight","textBottom"),
                     normalized=FALSE,site_at=.de_ellipse_site)
}
.de_bpmn_label_frame <- function(node) {
 kind <- node$NodeContentParams$kind
 if(!nzchar(node$label)||!kind %in% c("bpmn-start","bpmn-end","bpmn-timer-catch",
    "bpmn-gateway","bpmn-parallel-gateway","bpmn-inclusive-gateway"))return(NULL)
 bpmn <- node$metadata$bpmn
 label <- if(is.list(bpmn)&&is.list(bpmn$label))bpmn$label else list()
 bounds <- label$bounds;origin <- label$origin
 inferred_height <- node$NodeStyleParams$font_size*1.4*length(strsplit(paste0(node$label,"\n"),"\n",fixed=TRUE)[[1L]])
 finite <- function(x)is.numeric(x)&&length(x)==1L&&is.finite(x)
 if(is.list(bounds)&&is.list(origin)){
  values <- c(lapply(c("x","y","width"),function(key)bounds[[key]]),
              lapply(c("x","y"),function(key)origin[[key]]))
  if(all(vapply(values,finite,logical(1)))&&bounds$width>0){
   offset <- c(bounds$x-origin$x,bounds$y-origin$y)
   if(any(!is.finite(offset))).de_fail("BPMN label offsets exceed native coordinate range")
   return(c(offset,bounds$width,if(finite(bounds$height)&&bounds$height>0)bounds$height else inferred_height))
  }
 }
 imported <- is.list(bpmn)&&is.character(bpmn$diId)
 if(!imported&&kind!="bpmn-timer-catch")return(NULL)
 width <- node$NodeParams$width;height <- node$NodeParams$height
 caption_width <- max(width,140)
 used <- vapply(node$ports,`[[`,character(1),"side")
 side <- if(imported)c(setdiff(c("bottom","top","left","right"),used),"bottom")[[1L]] else "bottom"
 x <- switch(side,left=-caption_width-5,right=width+5,(width-caption_width)/2)
 y <- switch(side,bottom=height+5,top=-inferred_height-5,(height-inferred_height)/2)
 c(x,y,caption_width,inferred_height)
}

.de_office_backward_lead <- 30

.de_office_elbow <- function(start,end,source_box,target_box,obstacles) {
 axis <- if(start[3] %in% c(0,2)) 2L else 1L;cross <- 3L-axis
 a <- start[c(axis,cross)];b <- end[c(axis,cross)]
 dx <- b[1]-a[1];dy <- b[2]-a[2]
 if(abs(dx)<.01||abs(dy)<.01)return(NULL)
 source_sign <- if(start[3] %in% c(2,3)) 1 else -1
 target_sign <- if(end[3] %in% c(2,3)) 1 else -1
 perpendicular <- (end[3] %in% c(0,2))!=(axis==2L)
 backward <- !perpendicular&&source_sign!=target_sign&&dx*source_sign<0
 clear <- function(p,q,leaving=FALSE,arriving=FALSE){
  if(all(p==q))return(FALSE)
  along <- if(p[2]==q[2]) 1L else 2L
  i <- 2L*along-1L;j <- 4L-i
  fixed <- p[3L-along];lo <- min(p[along],q[along]);hi <- max(p[along],q[along])
  hits <- function(box)box[j]<fixed&&box[j+1L]>fixed&&box[i]<hi&&box[i+1L]>lo
  (leaving||!hits(source_box))&&(arriving||!hits(target_box))&&
   !any(obstacles[,j]<fixed & obstacles[,j+1L]>fixed & obstacles[,i]<hi & obstacles[,i+1L]>lo)
 }
 nominal <- (a[1]+b[1])/2
 if(backward){
  if(abs(dy)<1)return(NULL) # Preserve the separate near-level connector path.
  lead_a <- a[1]+source_sign*.de_office_backward_lead
  lead_b <- b[1]+target_sign*.de_office_backward_lead
  midpoint <- (a[2]+b[2])/2
  path <- list(a,c(lead_a,a[2]),c(lead_a,midpoint),c(lead_b,midpoint),c(lead_b,b[2]),b)
  if(all(vapply(seq_len(5L),function(i)clear(path[[i]],path[[i+1L]],i==1L,i==5L),logical(1))))return(NULL)
 }else if(!perpendicular&&source_sign!=target_sign){
  p <- c(nominal,a[2]);q <- c(nominal,b[2])
  if(clear(a,p,leaving=TRUE)&&clear(p,q)&&clear(q,b,arriving=TRUE))return(NULL)
 }

 boundary_values <- function(dimension){
  first <- dimension*2L-1L
  boxes <- rbind(obstacles,source_box,target_box)
  unique(c(boxes[,first]-.5,boxes[,first+1L]+.5))
 }
 lead <- 14
 terminals <- function(origin,direction,dimension){
  center <- if(dimension==1L)nominal else (a[2]+b[2])/2
  values <- unique(c(boundary_values(dimension),origin[dimension]+direction*lead,center))
  values <- values[(values-origin[dimension])*direction>=lead]
  head(values[order(abs(values-origin[dimension]),values)],16L)
 }
 starts <- Filter(function(u)clear(a,c(u,a[2]),leaving=TRUE),terminals(a,source_sign,1L))
 ends <- if(perpendicular) {
  Filter(function(v)clear(c(b[1],v),b,arriving=TRUE),terminals(b,target_sign,2L))
 } else Filter(function(t)clear(c(t,b[2]),b,arriving=TRUE),terminals(b,target_sign,1L))
 best <- NULL;best_length <- Inf
 consider <- function(points,guides){
  if(any(abs(guides)>2147483647))return(invisible(NULL))
  lengths <- vapply(seq_len(length(points)-1L),function(i)sum(abs(points[[i+1L]]-points[[i]])),numeric(1))
  length_sum <- sum(lengths)
  if(length_sum>=best_length)return(invisible(NULL))
  half <- length_sum/2;i <- which(cumsum(lengths)>=half)[1]
  p <- points[[i]];q <- points[[i+1L]]
  center <- p+(q-p)*(half-sum(lengths[seq_len(i-1L)]))/lengths[i]
  if(axis==2L){points <- lapply(points,rev);center <- rev(center)}
  best_length <<- length_sum
  best <<- list(preset=paste0('bentConnector',length(lengths)),values=guides,points=points,center=center)
 }
 if(perpendicular){
  corner <- c(b[1],a[2])
  if(dx*source_sign>0&&-dy*target_sign>0&&clear(a,corner,leaving=TRUE)&&clear(corner,b,arriving=TRUE)){
   consider(list(a,corner,b),numeric())
  }else for(u in starts)for(v in ends){
   p <- c(u,a[2]);q <- c(u,v);r <- c(b[1],v)
   if(clear(p,q)&&clear(q,r))consider(list(a,p,q,r,b),c((u-a[1])/dx,(v-a[2])/dy)*100000)
  }
 }else{
  for(u in starts){
   p <- c(u,a[2]);q <- c(u,b[2])
   if((u-b[1])*target_sign>=lead&&clear(p,q)&&clear(q,b,arriving=TRUE))
    consider(list(a,p,q,b),(u-a[1])/dx*100000)
  }
  if(is.null(best)){
   middle <- (a[2]+b[2])/2
   rails <- unique(c(boundary_values(2L),middle,a[2]-lead,a[2]+lead,b[2]-lead,b[2]+lead))
   for(v in head(rails[order(abs(rails-middle),rails)],24L)){
    reachable <- Filter(function(u)clear(c(u,a[2]),c(u,v)),starts)
    returning <- Filter(function(t)clear(c(t,v),c(t,b[2])),ends)
    for(u in reachable)for(t in returning){
     if(clear(c(u,v),c(t,v)))consider(list(a,c(u,a[2]),c(u,v),c(t,v),c(t,b[2]),b),
      c((u-a[1])/dx,(v-a[2])/dy,(t-a[1])/dx)*100000)
    }
   }
  }
 }
 best
}

.de_pptx <- function(d,path,search_elbows=TRUE) {
 if(!requireNamespace("zip",quietly=TRUE)).de_fail("Install the optional zip package for PowerPoint export")
 labels <- c(d$title,vapply(d$nodes,function(n)n$label,character(1)),vapply(d$nodes,function(n)n$ImageParams$alt,character(1)),unlist(lapply(d$nodes,function(n)unlist(n$NodeContentParams[c("details","footer","stereotype")]))),vapply(d$edges,function(e)e$label,character(1)))
 if(any(grepl("[\\x01-\\x08\\x0b\\x0c\\x0e-\\x1f]",labels,perl=TRUE))).de_fail("PowerPoint labels must contain XML-compatible text")
 parts <- jsonlite::fromJSON(system.file("pptx/template.json",package="DiagramEngine",mustWork=TRUE),simplifyVector=FALSE)
 esc <- function(x)gsub('"','&quot;',gsub("'","&apos;",gsub('>','&gt;',gsub('<','&lt;',gsub('&','&amp;',enc2utf8(as.character(x)),fixed=TRUE),fixed=TRUE),fixed=TRUE),fixed=TRUE),fixed=TRUE)
 emu <- function(x)sprintf("%.0f",round(x*9525))
 color <- function(c,opacity=1)paste0('<a:srgbClr val="',toupper(substring(c,2)),'"><a:alpha val="',sprintf("%.0f",round(opacity*100000)),'"/></a:srgbClr>')
 fill <- function(c,opacity=1)paste0('<a:solidFill>',color(c,opacity),'</a:solidFill>')
 first <- function(a,b)if(is.null(a))b else a
 font <- function(x)gsub("^['\"]|['\"]$","",trimws(strsplit(x,',',fixed=TRUE)[[1]][1]))
 text <- function(label,size,f,c,bold=FALSE,group=FALSE,opacity=1,highlight=NULL,angle=0,padding=TRUE,compartment=NULL,soft_lines=NULL) {
  backing <- if(is.null(highlight))'' else paste0('<a:highlight>',color(highlight,opacity),'</a:highlight>')
  lines <- strsplit(paste0(label,'\n'),"\n",fixed=TRUE)[[1]];if(!length(lines))lines <- ""
  align <- paste0('<a:pPr algn="',if(group)'l' else 'ctr','"',
   if(is.null(compartment))'/>' else paste0('><a:lnSpc><a:spcPts val="',round(size*105),'"/></a:lnSpc></a:pPr>'))
  if(!is.null(soft_lines))lines <- soft_lines
  runs <- paste0('<a:r><a:rPr lang="en-US" sz="',round(size*75),'" b="',as.integer(bold),'">',fill(c,opacity),backing,'<a:latin typeface="',esc(font(f)),'"/><a:ea typeface="',esc(font(f)),'"/><a:cs typeface="',esc(font(f)),'"/></a:rPr><a:t xml:space="preserve">',esc(lines),'</a:t></a:r>')
  if(!is.null(soft_lines))runs <- paste0(runs,collapse='<a:br/>')
  runs <- paste0('<a:p>',align,runs,'<a:endParaRPr lang="en-US"/></a:p>',collapse='')
  inset <- if(padding)' lIns="76200" rIns="76200" tIns="38100" bIns="38100"' else ' lIns="0" rIns="0" tIns="0" bIns="0"'
  if(!is.null(compartment)){
   inset <- sprintf(' lIns="%s" rIns="%s" tIns="%s" bIns="%s"',emu(compartment[1]),emu(compartment[1]),emu(compartment[2]),emu(compartment[3]))
   return(paste0('<p:txBody><a:bodyPr wrap="none"',inset,' anchor="t"><a:noAutofit/></a:bodyPr><a:lstStyle/>',runs,'</p:txBody>'))
  }
  paste0('<p:txBody><a:bodyPr',if(angle!=0)sprintf(' rot="%.0f"',round(angle*60000)),' wrap="square"',inset,' anchor="',if(group||!padding)'t' else 'ctr','"><a:normAutofit/></a:bodyPr><a:lstStyle/>',runs,'</p:txBody>')
 }
 nv <- function(tag,id,name,descr=''){sub <- if(tag=='cxnSp')'Cxn' else if(tag=='grpSp')'Grp' else '';paste0('<p:nv',sub,'SpPr><p:cNvPr id="',id,'" name="',esc(name),'" descr="',esc(descr),'"/><p:cNv',sub,'SpPr/><p:nvPr/></p:nv',sub,'SpPr>')}
 xfrm <- function(x,y,w,h,extra='')paste0('<a:xfrm',extra,'><a:off x="',emu(x),'" y="',emu(y),'"/><a:ext cx="',emu(w),'" cy="',emu(h),'"/></a:xfrm>')
 node_fill <- function(s,fallback){
  if(is.null(s$fill_end)&&!length(s$fill_stops))return(fill(first(s$fill,fallback),s$opacity*s$fill_opacity))
  gs <- function(offset,value,alpha)paste0('<a:gs pos="',sprintf("%.0f",round(offset*100000)),'">',color(value,alpha*s$opacity),'</a:gs>')
  stops <- s$fill_stops
  if(!length(stops))stops <- c(list(list(0,first(s$fill,fallback),s$fill_opacity)),
   if(!is.null(s$fill_middle))list(list(s$fill_middle_position,s$fill_middle,(s$fill_opacity+s$fill_end_opacity)/2)),
   list(list(1,s$fill_end,s$fill_end_opacity)))
  radial <- identical(s$fill_kind,"radial")
  if(radial)stops <- lapply(rev(stops),function(stop){stop[[1]] <- 1-stop[[1]];stop})
  geometry <- if(radial)'<a:path path="circle"><a:fillToRect l="50000" t="50000" r="50000" b="50000"/></a:path>' else
   paste0('<a:lin ang="',sprintf("%.0f",round(s$fill_angle%%360*60000)),'" scaled="1"/>')
  paste0('<a:gradFill rotWithShape="1"><a:gsLst>',paste0(vapply(stops,function(stop)do.call(gs,stop),character(1)),collapse=""),
   '</a:gsLst>',geometry,'</a:gradFill>')
 }
 stroke <- function(first,last,opacity){
  if(is.null(last))return(fill(first,opacity))
  paste0('<a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0">',color(first,opacity),
   '</a:gs><a:gs pos="100000">',color(last,opacity),'</a:gs></a:gsLst><a:lin ang="2700000" scaled="1"/></a:gradFill>')
 }
 effects <- function(s,shadow=FALSE){
  glow <- first(s$glow_color,s$halo_color)
  radius <- if(!is.null(s$glow_color))s$glow_radius else s$halo_radius
  result <- if(!is.null(glow)&&radius>0)paste0('<a:glow rad="',emu(radius),'">',color(glow,s$opacity),'</a:glow>') else ''
  custom <- !is.null(s$shadow_color)&&s$shadow_radius>0
  if(custom||(shadow&&!nzchar(result))){
   x <- if(custom)s$shadow_x else 0; y <- if(custom)s$shadow_y else 2
   direction <- sprintf("%.0f",round((atan2(y,x)*180/pi)%%360*60000)%%21600000)
   result <- paste0(result,'<a:outerShdw blurRad="',emu(if(custom)s$shadow_radius else 4),
    '" dist="',emu(sqrt(x*x+y*y)),'" dir="',direction,'" algn="ctr" rotWithShape="0">',
    color(if(custom)s$shadow_color else '#000000',(if(custom).48 else .12)*s$opacity),'</a:outerShdw>')
  }
  if(nzchar(result))paste0('<a:effectLst>',result,'</a:effectLst>') else ''
 }
 t <- d$ThemeParams;ink <- t$mode=='ink';preset <- .de_schema()$visualThemes[[t$mode]];theme <- list(accent=first(t$accent,first(preset$accent,if(ink)'#67d9dc' else '#087f8c')),background=first(t$background,first(preset$background,if(ink)'#10212c' else '#f4f7fb')),foreground=first(t$foreground,first(preset$foreground,if(ink)'#e8f1f7' else '#203448')),node=first(t$node_background,first(preset$node,if(ink)'#193441' else '#ffffff')),font=t$font_family)
 nodes <- new.env(hash=TRUE,parent=emptyenv());world <- new.env(hash=TRUE,parent=emptyenv());ids <- new.env(hash=TRUE,parent=emptyenv());media <- list();mapping <- list();counter <- length(d$nodes)+2L
 stencils <- .de_pptx_stencils()
 custom_shapes <- c("rectangle","roundrect","ellipse","polygon","database",names(stencils))
 custom_ports <- new.env(hash=TRUE,parent=emptyenv())
 for(i in seq_along(d$nodes)){
  n <- d$nodes[[i]];k <- .de_key(n$id);nodes[[k]] <- n;ids[[k]] <- i+1L
  if(n$NodeParams$shape %in% custom_shapes&&length(n$ports)){
   ports <- Filter(function(p)p$offset!=.5,n$ports)
   names(ports) <- vapply(ports,function(p)p$id,character(1))
   custom_ports[[k]] <- ports
  }
 }
 position <- function(n){k <- .de_key(n$id);if(is.null(world[[k]])){g <- n$NodeParams;p <- if(is.null(g$parent))c(0,0) else position(nodes[[.de_key(g$parent)]]);world[[k]] <- c(g$x,g$y)+p};world[[k]]}
 for(n in d$nodes)position(n)
 bpmn_labels <- setNames(lapply(d$nodes,.de_bpmn_label_frame),vapply(d$nodes,function(n).de_key(n$id),character(1)))
 nextid <- function(){id <- counter;counter <<- counter+1L;id}
 compact_arial_advances <- NULL
 arial_advances <- function(){
  if(is.null(compact_arial_advances)){
   compact_arial_advances <<- unlist(lapply(.de_schema()$compactCardArial,function(group){
    chars <- as.character(utf8ToInt(enc2utf8(group[[1L]])))
    setNames(rep(group[[2L]],length(chars)),chars)
   }))
  }
  compact_arial_advances
 }
 path_lines <- function(label,size,f,width,height){
  if(!tolower(font(f)) %in% c("arial","inter","aptos","calibri","segoe ui") ||
     nchar(label)<12L || nchar(label)>220L || height<size*2.7 ||
     !grepl("\\A[A-Za-z0-9._-]+(?:/[A-Za-z0-9._-]+){2,}\\z",label,perl=TRUE))return(NULL)
  glyphs <- utf8ToInt(label)
  widths <- arial_advances()[as.character(glyphs)]*size
  total <- sum(widths)
  if(!is.finite(total) || total<=width*1.10)return(NULL)
  left <- cumsum(widths)
  span <- pmax(left,total-left)
  choices <- which(glyphs==47L & span<=width)
  if(!length(choices))return(NULL)
  split <- choices[which.min(span[choices])]
  c(substr(label,1L,split),substr(label,split+1L,nchar(label)))
 }
 compact_compartments <- function(n,values){
  s <- n$NodeStyleParams;g <- n$NodeParams
  if(!identical(tolower(trimws(first(s$font_family,""))),"arial")||length(values)<2L)return(NULL)
  size <- s$font_size;step <- size*1.4; border <- s$border_width
  rows <- strsplit(paste0(unlist(values,use.names=FALSE),"\n"),"\n",fixed=TRUE)
  count <- lengths(rows)
  amount <- sum(count)*step+(length(values)-1L)*border
  pad <- min(8,(g$height-amount)/(2*length(values)))
  if(pad<1)return(NULL)
  advances <- arial_advances()
  row_width <- function(text){
   glyphs <- as.character(utf8ToInt(enc2utf8(text)))
   units <- advances[glyphs]
   if(anyNA(units))Inf else sum(units)*size
  }
  widest <- max(vapply(unlist(rows,use.names=FALSE),row_width,numeric(1)))
  minimum_inset <- max(1,border)
  available_inset <- (g$width-widest)/2
  if(available_inset<minimum_inset)return(NULL)
  x <- max(minimum_inset,min(8,available_inset))
  out <- list();y <- 0
  for(i in seq_along(values)){
   divider <- if(i==1L)0 else border
   height <- count[i]*step+2*pad+divider
   out[[i]] <- list(role=names(values)[i],text=values[[i]],y=y,height=height,compartment=c(x,pad+divider,pad))
   y <- y+height
  }
  out
 }
 sections <- function(n){
  c <- n$NodeContentParams;size <- n$NodeStyleParams$font_size
  if(!c$kind %in% c("uml-class","uml-component","erd-entity","service","bpmn-task"))return(list())
  values <- list(header=.de_content_header(c,n$label));for(k in c("details","footer"))if(nzchar(c[[k]]))values[[k]] <- c[[k]]
  y <- 0;out <- list()
  for(role in names(values)){
   body <- values[[role]]
   rows <- strsplit(paste0(body,"\n"),"\n",fixed=TRUE)[[1]]
   lines <- sum(pmax(1,ceiling(nchar(rows,type="chars")*size*.65/(n$NodeParams$width-24))))
   h <- max(if(role=="header")40 else 0,lines*size*1.4+16)
   out[[length(out)+1L]] <- list(role=role,text=body,y=y,height=h)
   y <- y+h
  }
  # The general estimate can reserve extra rows for narrow Arial text.
  if(y>n$NodeParams$height+.01){
   compact <- compact_compartments(n,values)
   if(!is.null(compact))return(compact)
  }
  out
 }
 shape <- function(n,x,y,id,group=FALSE){
  g <- n$NodeParams;s <- n$NodeStyleParams;if(n$NodeContentParams$kind=="bpmn-end")s$border_width <- s$border_width*3
  geom <- c(roundrect='roundRect',rectangle='rect',ellipse='ellipse',diamond='diamond',document='flowChartDocument',database='can','terminator'='flowChartTerminator','input-output'='flowChartInputOutput','subprocess'='flowChartPredefinedProcess','internal-storage'='flowChartInternalStorage','preparation'='flowChartPreparation','off-page'='flowChartOffpageConnector',cloud='cloud','manual-input'='flowChartManualInput','manual-operation'='flowChartManualOperation',note='foldedCorner',group='rect',image='rect',polygon='rect',sector='rect',path='rect')[[g$shape]]
  adjustment <- if(g$shape=='roundrect')round(min(.5,s$radius/min(g$width,g$height))*100000) else NULL
  adjust <- if(!is.null(adjustment))sprintf('<a:avLst><a:gd name="adj" fmla="val %.0f"/></a:avLst>',adjustment) else '<a:avLst/>'
  ports <- custom_ports[[.de_key(n$id)]]
  geometry <- if(g$shape=='polygon').de_polygon_geometry(g$vertices,ports=ports) else if(g$shape=='sector').de_polygon_geometry(list(),g) else if(g$shape=='path').de_polygon_geometry(list(),path=g$path) else paste0('<a:prstGeom prst="',geom,'">',adjust,'</a:prstGeom>')
  if(length(ports)&&g$shape %in% names(stencils))geometry <- .de_polygon_geometry(stencils[[g$shape]],ports=ports)
  else if(length(ports)&&g$shape=='rectangle')geometry <- .de_polygon_geometry(list(c(0,0),c(1,0),c(1,1),c(0,1)),ports=ports)
  else if(length(ports)&&g$shape=='roundrect')geometry <- .de_roundrect_geometry(adjustment,ports)
  else if(length(ports)&&g$shape=='database')geometry <- .de_database_geometry(ports)
  else if(length(ports)&&g$shape=='ellipse')geometry <- .de_ellipse_geometry(ports)
  border <- if(s$border_width==0)'<a:ln><a:noFill/></a:ln>' else paste0('<a:ln w="',emu(s$border_width),'">',stroke(first(s$border_color,theme$accent),s$stroke_end,s$opacity),'<a:prstDash val="',c(solid='solid',dashed='dash',dotted='dot')[[s$border_style]],'"/></a:ln>')
  props <- paste0(xfrm(x,y,g$width,g$height),geometry,node_fill(s,theme$node),border)
  props <- paste0(props,effects(s,s$shadow))
  src <- n$ImageParams$src
  backing <- if(nzchar(src)&&g$shape=='image')first(s$fill,theme$node) else NULL
  marker <- switch(n$NodeContentParams$kind, 'bpmn-parallel-gateway'='+', 'bpmn-inclusive-gateway'='\u25cb', 'bpmn-timer-catch'='\u25f7', '')
  bpmn <- n$metadata$bpmn
  if(n$NodeContentParams$kind=='bpmn-gateway'&&is.list(bpmn)&&
     (identical(bpmn$isMarkerVisible,'true')||is.character(bpmn$diId)&&!identical(bpmn$isMarkerVisible,'false')))
   marker <- '\u00d7'
  external <- bpmn_labels[[.de_key(n$id)]]
  label <- if(!is.null(external))marker else if(nzchar(marker))paste0(marker,if(nzchar(n$label))paste0('\n',n$label) else '') else n$label
  face_font <- first(s$font_family,theme$font)
  soft_lines <- NULL
  if(g$shape %in% c("rectangle","roundrect") && n$NodeContentParams$kind=="plain" && s$label_angle==0 && !nzchar(src)){
   corner <- if(g$shape=="roundrect")min(s$radius,g$width/2,g$height/2)*.58578 else 0
   soft_lines <- path_lines(label,s$font_size,face_font,g$width-16-corner,g$height-8-corner)
  }
  txt <- text(label,s$font_size,face_font,first(s$color,theme$foreground),s$font_weight>=600,group,s$opacity,highlight=backing,angle=if(group||nzchar(src))0 else s$label_angle,soft_lines=soft_lines)
  result <- paste0('<p:sp>',nv('sp',id,paste0('DE node ',.de_key(n$id)),.de_json(n$id)),'<p:spPr>',props,'</p:spPr>',txt,'</p:sp>')
  if(!is.null(external)){
   labelid <- nextid()
   mapping[[length(mapping)+1L]] <<- list(kind='node-label',id=n$id,object=labelid)
   result <- paste0(result,'<p:sp>',nv('sp',labelid,paste0('DE BPMN label ',.de_key(n$id))),'<p:spPr>',
    xfrm(x+external[1],y+external[2],external[3],external[4]),
    '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr>',
    text(n$label,s$font_size,first(s$font_family,theme$font),first(s$color,theme$foreground),
      s$font_weight>=600,opacity=s$opacity,padding=FALSE),'</p:sp>')
  }
  parts <- sections(n)
  if(length(parts)){
   if(sum(vapply(parts,`[[`,numeric(1),"height"))>g$height+.01).de_fail("Technical compartments exceed node height; enlarge node or use browser Fit labels before PowerPoint export")
   result <- sub(txt,"",result,fixed=TRUE)
   for(v in parts){contentid <- nextid();mapping[[length(mapping)+1L]] <<- list(kind='node-content',id=n$id,role=v$role,object=contentid)
    result <- paste0(result,'<p:sp>',nv('sp',contentid,paste0('DE ',v$role,' ',.de_key(n$id))),'<p:spPr>',xfrm(x,y+v$y,g$width,v$height),'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr>',text(v$text,s$font_size,first(s$font_family,theme$font),first(s$color,theme$foreground),if(v$role=='header')s$font_weight>=600 else FALSE,v$role!='header',s$opacity,compartment=v$compartment),'</p:sp>')
    if(v$y>0)result <- paste0(result,'<p:sp>',nv('sp',nextid(),paste0('DE compartment divider ',v$role,' ',.de_key(n$id))),'<p:spPr>',xfrm(x,y+v$y,g$width,0),'<a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="',emu(s$border_width),'">',fill(first(s$border_color,theme$accent),s$opacity),'</a:ln></p:spPr></p:sp>')
   }
  }
  if(nzchar(src)&&g$shape=="image"){
   result <- sub(txt,"",result,fixed=TRUE)
   if(!grepl('^data:image/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$',src)).de_fail('PowerPoint images require inline PNG/JPEG; external/other formats are not fetched or silently dropped')
   ext <- if(startsWith(src,'data:image/png'))'png' else 'jpeg';rid <- paste0('rIdImage',length(media)+1L);filename <- paste0('image',length(media)+1L,'.',ext);media[[rid]] <<- list(name=filename,data=jsonlite::base64_dec(sub('^[^,]+,','',src)))
   picture <- .de_picture_placement(media[[rid]]$data,ext,n$ImageParams$fit,x,y,g$width,g$height)
   result <- paste0(result,'<p:pic><p:nvPicPr><p:cNvPr id="',nextid(),'" name="',esc(paste0('DE image ',.de_key(n$id))),'" descr="',esc(n$ImageParams$alt),'"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="',rid,'"/>',picture$crop,'<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>',do.call(xfrm,as.list(picture$box)),'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>')
   result <- paste0(result,'<p:sp>',nv('sp',nextid(),paste0('DE image label ',.de_key(n$id))),'<p:spPr>',xfrm(x,y,g$width,g$height),'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr>',txt,'</p:sp>')
  };result
 }
 ancestors <- function(n){result <- character();p <- n$NodeParams$parent;while(!is.null(p)){k <- .de_key(p);result <- c(result,k);p <- nodes[[k]]$NodeParams$parent};result}
 edgeparent <- function(e){a <- ancestors(nodes[[.de_key(e$source)]]);b <- ancestors(nodes[[.de_key(e$target)]]);k <- a[a %in% b];if(length(k))k[1] else NULL}
 endpoint <- function(e,role){n <- nodes[[.de_key(e[[role]])]];g <- n$NodeParams;xy <- position(n);p <- e$EdgeParams[[paste0(role,'_port')]];side <- switch(d$LayoutParams$direction,LR=c('right','left'),RL=c('left','right'),TB=c('bottom','top'),BT=c('top','bottom'))[if(role=='source')1 else 2];offset <- .5
  if(is.null(p)&&d$LayoutParams$algorithm=='elk-radial'&&!length(e$EdgeParams$waypoints)&&.de_key(e$source)!=.de_key(e$target)){
   other <- nodes[[.de_key(e[[if(role=='source')'target' else 'source']])]]
   at <- position(other); dim <- other$NodeParams
   dx <- at[1]-xy[1]+(dim$width-g$width)/2; dy <- at[2]-xy[2]+(dim$height-g$height)/2
   horizontal <- abs(dx)-(g$width+dim$width)/2; vertical <- abs(dy)-(g$height+dim$height)/2
   if(max(horizontal,vertical)>0)side <- if(horizontal>=vertical){if(dx>0)'right' else 'left'}else{if(dy>0)'bottom' else 'top'}
  }
  if(!is.null(p)){port <- Filter(function(v)v$id==p,n$ports)[[1]];side <- port$side;offset <- port$offset}
  ports <- custom_ports[[.de_key(n$id)]]
  stencil <- if(length(ports))stencils[[g$shape]] else NULL
  if(is.null(stencil)&&g$shape %in% c('path','sector','terminator','input-output','subprocess','internal-storage','preparation','off-page','cloud','manual-input','manual-operation'))offset <- .5
  delta <- switch(side,top=c(g$width*offset,0,0),right=c(g$width,g$height*offset,3),bottom=c(g$width*offset,g$height,2),left=c(0,g$height*offset,1))
  site <- delta[3]
  if(g$shape=='ellipse'){
   delta[1:2] <- .de_ellipse_site(side,offset)*c(g$width,g$height)
   # The Office preset interleaves diagonal and cardinal sites.
   if(!length(ports))site <- 2L*site
  }else if(g$shape=='polygon'||!is.null(stencil)){
   vertices <- if(is.null(stencil))g$vertices else stencil
   delta[1:2] <- .de_polygon_site(vertices,side,offset)*c(g$width,g$height)
  }else if(g$shape=='input-output'){
   site <- c(top=1,left=2,bottom=4,right=5)[[side]]
   delta[1] <- c(top=.5,left=.1,bottom=.5,right=.9)[[side]]*g$width
  }else if(g$shape=='cloud'){
   site <- c(right=0,bottom=1,left=2,top=3)[[side]]
   delta[1] <- c(top=.5,left=67/21600,bottom=.5,right=21582/21600)[[side]]*g$width
   delta[2] <- c(top=1235/21600,left=.5,bottom=21577/21600,right=.5)[[side]]*g$height
  }else if(g$shape=='manual-input'&&side=='top')delta[2] <- .1*g$height
  else if(g$shape=='manual-operation')delta[1] <- c(top=.5,left=.1,bottom=.5,right=.9)[[side]]*g$width
  if(length(ports)&&!is.null(p)&&offset!=.5)site <- 3L+match(p,names(ports))
  c(xy+delta[1:2],delta[3],site)}
 manual_preset <- function(e){
  g <- e$EdgeParams
  if(g$routing=='curve'||!length(g$waypoints))return(NULL)
  a <- endpoint(e,'source');b <- endpoint(e,'target');axis <- if(a[3] %in% c(0,2))2L else 1L
  cross <- 3L-axis;spans <- b[1:2]-a[1:2];flat <- spans[cross]==0
  distance <- function(p,q)sqrt(sum((p-q)^2))
  stub <- function(at,pin){
   direction <- list(c(0,-1),c(-1,0),c(0,1),c(1,0))[[at[3]+1]]
   at[1:2]+direction*min(16,distance(at[1:2],pin)/2)
  }
  pins <- lapply(g$waypoints,unlist)
  if(g$routing=='orthogonal'){
   interior <- c(list(stub(a,pins[[1]])),pins,list(stub(b,tail(pins,1)[[1]])))
   path <- list(a[1:2],interior[[1]])
   for(i in seq_len(length(interior)-1L)){
    p <- interior[[i]];q <- interior[[i+1L]];path <- c(path,list(c(q[1],p[2]),q))
   }
   path <- c(path,list(b[1:2]))
  }else path <- c(list(a[1:2]),pins,list(b[1:2]))
  corners <- list()
  for(p in path){
   n <- length(corners)
   if(n&&all(p==corners[[n]]))next
   if(n>=2L){
    u <- corners[[n-1L]];v <- corners[[n]]
    on_segment <- any(vapply(1:2,function(i){
     j <- 3L-i;u[i]==v[i]&&v[i]==p[i]&&v[j]>=min(u[j],p[j])&&v[j]<=max(u[j],p[j])
    },logical(1)))
    if(on_segment){corners[[n]] <- p;next}
   }
   corners[[n+1L]] <- p
  }
  n <- length(corners)
  legs <- n-1L
  s <- e$EdgeStyleParams
  chain <- legs>=6L&&legs<=24L&&g$routing=='orthogonal'&&.de_key(e$source)!=.de_key(e$target)&&
   s$dash=='solid'&&s$opacity==1&&is.null(s$stroke_end)&&
   !( (!is.null(s$glow_color)&&s$glow_radius>0) || (!is.null(s$halo_color)&&s$halo_radius>0) )
  target_axis <- if(b[3] %in% c(0,2))2L else 1L
  if(!(chain||(legs>=2L&&legs<=5L))||(if(legs%%2L)axis else 3L-axis)!=target_axis)return(NULL)
  if(!chain&&(abs(spans[axis])<.01||(!flat&&abs(spans[cross])<.01)))return(NULL)
  lengths <- numeric(n-1L)
  for(i in seq_len(n-1L)){
   j <- if(i%%2L)axis else 3L-axis
   if(corners[[i]][3L-j]!=corners[[i+1L]][3L-j])return(NULL)
   lengths[i] <- distance(corners[[i]],corners[[i+1L]])
   if(chain&&lengths[i]<.01)return(NULL)
  }
  if(chain){
   preset <- 'chain'
   values <- numeric()
  }else{
   if(flat){
    if(legs!=5L)return(NULL)
    # Keep the guide usable when the authored route returns to its baseline.
    spans[cross] <- .25
   }
   adj <- function(p,i)(p[i]-a[i])/spans[i]*100000
   # Office derives the final elbow from the two endpoints.
   preset <- paste0('bentConnector',legs)
   values <- vapply(seq_len(legs-2L),function(i)adj(corners[[i+1L]],if(i%%2L)axis else 3L-axis),numeric(1))
   if(any(abs(values)>2147483647))return(NULL)
  }
  half <- sum(lengths)/2;i <- which(cumsum(lengths)>=half)[1]
  p <- corners[[i]];q <- corners[[i+1L]]
  center <- p+(q-p)*(half-sum(lengths[seq_len(i-1L)]))/lengths[i]
  list(preset=preset,values=values,points=corners,center=center)
 }
 authored <- Filter(function(e)length(e$EdgeParams$waypoints)>0L,d$edges)
 manual <- setNames(lapply(authored,manual_preset),vapply(authored,function(e).de_key(e$id),character(1)))
 obstacle_routes <- new.env(hash=TRUE,parent=emptyenv())
 if(length(d$nodes)<=75L&&length(d$edges)<=150L){
  bodies <- Filter(function(n)n$NodeParams$shape!="group",d$nodes)
  body_ids <- vapply(bodies,function(n).de_key(n$id),character(1))
  for(e in d$edges){
   if(e$EdgeParams$routing!="orthogonal"||length(e$EdgeParams$waypoints))next
   a <- endpoint(e,"source");b <- endpoint(e,"target")
   axis <- if(a[3] %in% c(0,2))2L else 1L;cross <- 3L-axis
   start <- a[axis];end <- b[axis];lower <- min(start,end);upper <- max(start,end)
   if(upper-lower<16)next
   expected <- if(axis==2L)c(2,0) else c(3,1)
   if(start>end)expected <- rev(expected)
   if(any(c(a[3],b[3])!=expected))next
   pad <- max(8,e$EdgeStyleParams$width/2+4)
   other <- !body_ids %in% c(.de_key(e$source),.de_key(e$target))
   boxes <- t(vapply(bodies[other],function(n){
    xy <- position(n);size <- c(n$NodeParams$width,n$NodeParams$height)
    c(xy[axis]-pad,xy[axis]+size[axis]+pad,xy[cross]-pad,xy[cross]+size[cross]+pad)
   },numeric(4)))
   boxes <- boxes[boxes[,1]<upper&boxes[,2]>lower,,drop=FALSE]
   middle <- a[cross]
   if(middle!=b[cross]){
    # Translate the default three-leg elbow only if it touches another shape.
    if(abs(middle-b[cross])<.01||!nrow(boxes))next
    destination <- b[cross]
    low <- min(middle,destination);high <- max(middle,destination)
    default <- (start+end)/2
    blocked <- function(turn){
     first <- sort(c(start,turn));last <- sort(c(turn,end))
     any((boxes[,3]<=middle&boxes[,4]>=middle&boxes[,1]<first[2]&boxes[,2]>first[1]) |
         (boxes[,3]<=destination&boxes[,4]>=destination&boxes[,1]<last[2]&boxes[,2]>last[1]) |
         (boxes[,1]<=turn&boxes[,2]>=turn&boxes[,3]<high&boxes[,4]>low))
    }
    if(!blocked(default))next
    turns <- unique(c(boxes[,1]-.5,boxes[,2]+.5))
    for(turn in turns[order(abs(turns-default),turns)]){
     if(turn<lower+4||turn>upper-4||blocked(turn))next
     at <- (middle+destination)/2
     center <- if(axis==1L)c(turn,at) else c(at,turn)
     obstacle_routes[[.de_key(e$id)]] <- list(preset='bentConnector3',values=(turn-start)/(end-start)*100000,center=center)
     break
    }
    next
   }
   blockers <- boxes[boxes[,3]<=middle&boxes[,4]>=middle,,drop=FALSE]
   if(!nrow(blockers))next
   left <- lower+min(16,(min(blockers[,1])-lower)/2)
   right <- upper-min(16,(upper-max(blockers[,2]))/2)
   if(left-lower<4||upper-right<4)next
   corridors <- unique(c(boxes[,3]-.5,boxes[,4]+.5))
   for(at in corridors[order(abs(corridors-middle),corridors)]){
    adjustment <- (at-middle)/.25*100000
    if(abs(adjustment)>2147483647)next
    lo <- min(middle,at);hi <- max(middle,at)
    if(any(((boxes[,1]<left&boxes[,2]>left)|(boxes[,1]<right&boxes[,2]>right))&boxes[,3]<hi&boxes[,4]>lo |
           boxes[,1]<right&boxes[,2]>left&boxes[,3]<at&boxes[,4]>at))next
    bends <- if(start<end)c(left,right) else c(right,left)
    center <- if(axis==1L)c((start+end)/2,at) else c(at,(start+end)/2)
    values <- (bends-start)/(end-start)*100000
    obstacle_routes[[.de_key(e$id)]] <- list(preset='bentConnector5',values=c(values[1],adjustment,values[2]),center=center)
    break
   }
  }
 }
 elbows <- new.env(hash=TRUE,parent=emptyenv())
 if(search_elbows&&length(d$nodes)<=75L&&length(d$edges)<=150L){
  for(e in d$edges){
   identity <- .de_key(e$id);source <- .de_key(e$source);target <- .de_key(e$target)
   if(e$EdgeParams$routing!='orthogonal'||identity %in% names(manual)||!is.null(obstacle_routes[[identity]])||
      source==target||!all(c(nodes[[source]]$NodeParams$shape,nodes[[target]]$NodeParams$shape) %in% c('rectangle','roundrect')))next
   a <- endpoint(e,'source');b <- endpoint(e,'target')
   axis <- if(a[3] %in% c(0,2))2L else 1L;cross <- 3L-axis
   pad <- max(8,e$EdgeStyleParams$width/2+4)
   bounds <- function(n,margin){
    xy <- position(n);size <- c(n$NodeParams$width,n$NodeParams$height)
    c(xy[axis]-margin,xy[axis]+size[axis]+margin,xy[cross]-margin,xy[cross]+size[cross]+margin)
   }
   boxes <- t(vapply(bodies[!body_ids %in% c(source,target)],bounds,numeric(4),margin=pad))
   elbows[[identity]] <- .de_office_elbow(a,b,bounds(nodes[[source]],0),bounds(nodes[[target]],0),boxes)
  }
 }
 caption_size <- function(e){
  size <- e$EdgeStyleParams$font_size;width <- max(200,size*2+16)
  lines <- strsplit(paste0(e$label,'\n'),'\n',fixed=TRUE)[[1]]
  c(width,max(30,sum(pmax(1,ceiling(nchar(lines,type='chars')*size/(width-16))))*size*1.4+8))
 }
 exterior_loops <- new.env(hash=TRUE,parent=emptyenv())
 if(search_elbows)for(e in d$edges){
  g <- e$EdgeParams
  if(g$routing!='orthogonal'||length(g$waypoints)||.de_key(e$source)!=.de_key(e$target))next
  if(!nodes[[.de_key(e$source)]]$NodeParams$shape %in% c('rectangle','roundrect'))next
  a <- endpoint(e,'source');b <- endpoint(e,'target')
  axis <- if(a[3] %in% c(0,2))2L else 1L;cross <- 3L-axis
  padding <- max(28,g$arrow_size+10,e$EdgeStyleParams$width+8)
  if(a[3]!=b[3]||a[axis]!=b[axis]||abs(a[cross]-b[cross])<padding)next
  depth <- if(nzchar(e$label))max(padding,caption_size(e)[axis]/2+12) else padding
  adjustment <- depth/.25*100000
  if(adjustment>2147483647)next
  direction <- if(a[3] %in% c(2,3))1 else -1
  rail <- a[axis]+direction*depth
  first_point <- a[1:2];last_point <- b[1:2]
  first_point[axis] <- last_point[axis] <- rail
  exterior_loops[[.de_key(e$id)]] <- list(preset='bentConnector3',values=direction*adjustment,
   points=list(first_point,last_point),center=(first_point+last_point)/2)
 }
 native_route <- function(e){
  identity <- .de_key(e$id)
  first(manual[[identity]],first(elbows[[identity]],exterior_loops[[identity]]))
 }
 # Canvas bounds and exported caption objects share the same native rectangle.
 caption <- function(e){a <- endpoint(e,'source');b <- endpoint(e,'target');g <- e$EdgeParams
  size <- caption_size(e);width <- size[1];height <- size[2]
  route <- native_route(e)
  clear <- obstacle_routes[[.de_key(e$id)]]
  xy <- if(!is.null(route))route$center else if(!is.null(clear))clear$center else (a[1:2]+b[1:2])/2
  c(xy[1]+g$label_offset_x-width/2,xy[2]+g$label_offset_y-height/2,width,height)}
 captions <- c(lapply(Filter(function(e)nzchar(e$label),d$edges),caption),
  lapply(names(Filter(Negate(is.null),bpmn_labels)),function(k) {
    rect <- bpmn_labels[[k]]
    rect[1:2] <- rect[1:2]+world[[k]]
    rect
  }))
 detours <- new.env(hash=TRUE,parent=emptyenv())
 extra <- lapply(as.list(obstacle_routes),function(route)route$center)
 for(e in d$edges){
  route <- native_route(e)
  if(!is.null(route)){extra <- c(extra,route$points);next}
  if(e$EdgeParams$routing!='orthogonal'||identical(e$source,e$target))next
  a <- endpoint(e,'source');b <- endpoint(e,'target');ns <- list(nodes[[.de_key(e$source)]],nodes[[.de_key(e$target)]])
  horizontal <- (a[3]==3&&b[3]==1&&b[1]<=a[1])||(a[3]==1&&b[3]==3&&b[1]>=a[1]);vertical <- (a[3]==2&&b[3]==0&&b[2]<=a[2])||(a[3]==0&&b[3]==2&&b[2]>=a[2])
  if(horizontal){extra[[length(extra)+1L]] <- c(a[1]+if(a[3]==3)30 else -30,a[2]);extra[[length(extra)+1L]] <- c(b[1]+if(b[3]==3)30 else -30,b[2])}
  else if(vertical){extra[[length(extra)+1L]] <- c(a[1],a[2]+if(a[3]==2)30 else -30);extra[[length(extra)+1L]] <- c(b[1],b[2]+if(b[3]==2)30 else -30)}
  if(horizontal&&abs(b[2]-a[2])<1){coordinate <- if(b[2]<a[2])max(vapply(ns,function(n)position(n)[2]+n$NodeParams$height,numeric(1)))+30 else min(vapply(ns,function(n)position(n)[2],numeric(1)))-30;detours[[.de_key(e$id)]] <- abs(coordinate-a[2]);extra[[length(extra)+1L]] <- c((a[1]+b[1])/2,coordinate)}
  else if(vertical&&abs(b[1]-a[1])<1){coordinate <- if(b[1]>=a[1])min(vapply(ns,function(n)position(n)[1],numeric(1)))-30 else max(vapply(ns,function(n)position(n)[1]+n$NodeParams$width,numeric(1)))+30;detours[[.de_key(e$id)]] <- abs(coordinate-a[1]);extra[[length(extra)+1L]] <- c(coordinate,(a[2]+b[2])/2)}
 }

 # Slide placement follows occupied content, independently of the world origin.
 lefts <- c(vapply(d$nodes,function(n)position(n)[1],numeric(1)),vapply(captions,function(c)c[1],numeric(1)),vapply(extra,function(v)v[1],numeric(1)))
 tops <- c(vapply(d$nodes,function(n)position(n)[2],numeric(1)),vapply(captions,function(c)c[2],numeric(1)),vapply(extra,function(v)v[2],numeric(1)))
 rights <- c(vapply(d$nodes,function(n)position(n)[1]+n$NodeParams$width,numeric(1)),vapply(captions,function(c)c[1]+c[3],numeric(1)),vapply(extra,function(v)v[1],numeric(1)))
 bottoms <- c(vapply(d$nodes,function(n)position(n)[2]+n$NodeParams$height,numeric(1)),vapply(captions,function(c)c[2]+c[4],numeric(1)),vapply(extra,function(v)v[2],numeric(1)))
 minx <- (if(length(lefts))min(lefts) else 0)-30
 miny <- (if(length(tops))min(tops) else 0)-30
 w <- max(96,(if(length(rights))max(rights) else 300)-minx+30)
 h <- max(96,(if(length(bottoms))max(bottoms) else 180)-miny+30)
 if(max(w,h)>5376){
  if(length(elbows)||length(exterior_loops))return(.de_pptx(d,path,search_elbows=FALSE))
  .de_fail('PowerPoint canvas exceeds 56 inches including captions; reduce manual coordinates/dimensions or caption offsets')
 }
 connector <- function(id,name,source,source_site,target,target_site){
  paste0('<p:nvCxnSpPr><p:cNvPr id="',id,'" name="',esc(name),'"/><p:cNvCxnSpPr>',
   '<a:stCxn id="',source,'" idx="',source_site,'"/><a:endCxn id="',target,'" idx="',target_site,
   '"/></p:cNvCxnSpPr><p:nvPr/></p:nvCxnSpPr>')
 }
 markers <- function(g,first=TRUE,last=TRUE){
  arrow <- c(triangle='triangle',arrow='arrow',circle='oval',none='none')[[g$arrowhead]]
  size <- if(g$arrow_size<7)'sm' else if(g$arrow_size>10)'lg' else 'med'
  paste0('<a:headEnd type="',if(first&&g$direction=='bidirectional')arrow else 'none',
   '" w="',size,'" len="',size,'"/><a:tailEnd type="',if(last&&g$direction!='undirected')arrow else 'none',
   '" w="',size,'" len="',size,'"/>')
 }
 edge_caption <- function(e,origin){
  if(!nzchar(e$label))return('')
  s <- e$EdgeStyleParams
  rect <- caption(e)
  labelid <- nextid()
  mapping[[length(mapping)+1L]] <<- list(kind='edge-label',id=e$id,object=labelid)
  paste0('<p:sp>',nv('sp',labelid,paste0('DE edge label ',.de_key(e$id))),'<p:spPr>',
   xfrm(rect[1]-origin[1],rect[2]-origin[2],rect[3],rect[4]),'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>',
   '<a:noFill/><a:ln><a:noFill/></a:ln></p:spPr>',
   text(e$label,s$font_size,first(s$font_family,theme$font),first(s$label_color,first(s$color,theme$foreground)),
        opacity=s$opacity,highlight=theme$node),'</p:sp>')
 }
 route_joint_geometry <- paste0(
  '<a:custGeom><a:gdLst><a:gd name="cx" fmla="*/ w 1 2"/><a:gd name="cy" fmla="*/ h 1 2"/></a:gdLst>',
  '<a:cxnLst><a:cxn ang="0"><a:pos x="cx" y="cy"/></a:cxn></a:cxnLst>',
  '<a:pathLst><a:path w="100000" h="100000"><a:moveTo><a:pt x="0" y="0"/></a:moveTo>',
  '<a:lnTo><a:pt x="100000" y="0"/></a:lnTo><a:lnTo><a:pt x="100000" y="100000"/></a:lnTo>',
  '<a:lnTo><a:pt x="0" y="100000"/></a:lnTo><a:close/></a:path></a:pathLst></a:custGeom>')
 route_chain <- function(e,origin,points,primary,source_site,target_site){
  s <- e$EdgeStyleParams;g <- e$EdgeParams;k <- .de_key(e$id)
  legs <- length(points)-1L
  sites <- numeric(length(points))
  ends <- numeric(length(points))
  ends[c(1,length(points))] <- c(ids[[.de_key(e$source)]],ids[[.de_key(e$target)]])
  sites[c(1,length(points))] <- c(source_site,target_site)
  joints <- character(legs-1L);parts <- character(legs)
  for(i in seq_along(joints)){
   joint <- nextid()
   ends[i+1L] <- joint
   mapping[[length(mapping)+1L]] <<- list(kind='edge-joint',id=e$id,object=joint,joint=i)
   xy <- points[[i+1L]]-origin-1
   joints[i] <- paste0('<p:sp>',nv('sp',joint,paste0('DE route joint ',k,':',i)),
    '<p:spPr>',xfrm(xy[1],xy[2],2,2),route_joint_geometry,'<a:noFill/><a:ln><a:noFill/></a:ln></p:spPr></p:sp>')
  }
  for(i in seq_along(parts)){
   first_part <- i==1L;last_part <- i==legs
   segment <- if(first_part)primary else nextid()
   name <- if(first_part)paste0('DE edge ',k) else paste0('DE route segment ',k,':',i)
   if(!first_part)mapping[[length(mapping)+1L]] <<- list(kind='edge-part',id=e$id,object=segment,segment=i)
   a <- points[[i]]; b <- points[[i+1L]];xy <- pmin(a,b)-origin;extent <- abs(b-a)
   flips <- paste0(if(b[1]<a[1])' flipH="1"' else '',if(b[2]<a[2])' flipV="1"' else '')
   parts[i] <- paste0('<p:cxnSp>',connector(segment,name,ends[i],sites[i],ends[i+1L],sites[i+1L]),
    '<p:spPr>',xfrm(xy[1],xy[2],extent[1],extent[2],flips),'<a:prstGeom prst="line"><a:avLst/></a:prstGeom>',
    '<a:ln w="',emu(s$width),'" cap="rnd">',fill(first(s$color,theme$accent)),
    '<a:prstDash val="solid"/>',markers(g,first_part,last_part),'</a:ln></p:spPr></p:cxnSp>')
  }
  paste0(c(joints,parts),collapse='')
 }
 edge <- function(e,origin){
  g <- e$EdgeParams;s <- e$EdgeStyleParams;a <- endpoint(e,'source');b <- endpoint(e,'target');id <- nextid();mapping[[length(mapping)+1L]] <<- list(kind='edge',id=e$id,object=id)
  route <- native_route(e)
  clear <- obstacle_routes[[.de_key(e$id)]]
  if(!is.null(route)&&route$preset=='chain'){
   mapping[[length(mapping)]]$waypointGeometry <<- 'native-chain'
   mapping[[length(mapping)]]$routeSegments <<- length(route$points)-1L
   return(paste0(route_chain(e,origin,route$points,id,a[4],b[4]),edge_caption(e,origin)))
  }
  if(length(g$waypoints))mapping[[length(mapping)]]$waypointGeometry <<- if(is.null(route))'companion-only' else 'native-orthogonal'
  x <- min(a[1],b[1])-origin[1];y <- min(a[2],b[2])-origin[2];dx <- max(abs(b[1]-a[1]),.01);dy <- max(abs(b[2]-a[2]),.01)
  flat_manual <- !is.null(route)&&route$preset=='bentConnector5'&&
   (if(a[3] %in% c(0,2))a[1]==b[1] else a[2]==b[2])
  if(flat_manual||!is.null(detours[[.de_key(e$id)]])||(!is.null(clear)&&clear$preset=='bentConnector5')){if(a[3] %in% c(0,2))dx <- max(dx,.25) else dy <- max(dy,.25)}
  # Keep a nonzero normal extent for the exterior return guide.
  if(!is.null(exterior_loops[[.de_key(e$id)]])){if(a[3] %in% c(0,2))dy <- .25 else dx <- .25}
  cnv <- connector(id,paste0('DE edge ',.de_key(e$id)),ids[[.de_key(e$source)]],a[4],ids[[.de_key(e$target)]],b[4])
  extra <- paste0(if(b[1]<a[1])' flipH="1"' else '',if(b[2]<a[2])' flipV="1"' else '')
  # Clockwise rotation takes local +x down the slide and local +y left.
  transform <- if(a[3] %in% c(0,2)&&(!is.null(route)||g$routing!='straight'))xfrm(x+(dx-dy)/2,y+(dy-dx)/2,dy,dx,paste0(' rot="5400000"',if(b[2]<a[2])' flipH="1"' else '',if(b[1]>=a[1])' flipV="1"' else '')) else xfrm(x,y,dx,dy,extra)
  preset <- c(straight='line',orthogonal='bentConnector3',curve='curvedConnector3')[[g$routing]];adjust <- '<a:avLst/>'
  # Backward ports face away from the other shape. Negative adjustments on both ends
  # keep the stroke outside the nodes. Curves need those legs too.
  horizontal <- (a[3]==3&&b[3]==1&&b[1]<=a[1])||(a[3]==1&&b[3]==3&&b[1]>=a[1])
  vertical <- (a[3]==2&&b[3]==0&&b[2]<=a[2])||(a[3]==0&&b[3]==2&&b[2]>=a[2])
  if(g$routing %in% c('orthogonal','curve')&&!identical(e$source,e$target)&&(horizontal||vertical)){
   preset <- if(g$routing=='orthogonal')'bentConnector5' else 'curvedConnector5';length <- if(vertical)dy else dx;cross <- if(vertical)dx else dy;stub <- .de_office_backward_lead/length*100000;middle <- if(!is.null(detours[[.de_key(e$id)]]))-detours[[.de_key(e$id)]]/cross*100000 else 50000
   adjust <- paste0('<a:avLst>',paste0('<a:gd name="',c('adj1','adj2','adj3'),'" fmla="val ',sprintf('%.0f',round(c(-stub,middle,100000+stub))),'"/>',collapse=''),'</a:avLst>')
  }
  if(!is.null(route)){
   preset <- route$preset
   adjust <- if(length(route$values))paste0('<a:avLst>',paste0('<a:gd name="adj',seq_along(route$values),'" fmla="val ',sprintf('%.0f',round(route$values)),'"/>',collapse=''),'</a:avLst>') else '<a:avLst/>'
  }else if(!is.null(clear)){
   preset <- clear$preset
   adjust <- paste0('<a:avLst>',paste0('<a:gd name="adj',seq_along(clear$values),'" fmla="val ',sprintf('%.0f',round(clear$values)),'"/>',collapse=''),'</a:avLst>')
  }
  props <- paste0(transform,'<a:prstGeom prst="',preset,'">',adjust,'</a:prstGeom><a:ln w="',emu(s$width),'">',stroke(first(s$color,theme$accent),s$stroke_end,s$opacity),'<a:prstDash val="',c(solid='solid',dashed='dash',dotted='dot')[[s$dash]],'"/>',markers(g),'</a:ln>',effects(s))
  result <- paste0('<p:cxnSp>',cnv,'<p:spPr>',props,'</p:spPr></p:cxnSp>')
  paste0(result,edge_caption(e,origin))
 }
 # Typed keys always have a type prefix. Use a distinct key for slide-level objects.
 root <- "slide-root"
 ns <- d$nodes[order(vapply(d$nodes,function(n)n$NodeParams$z_index,numeric(1)))]
 es <- d$edges[order(vapply(d$edges,function(e)e$EdgeParams$z_index,numeric(1)))]
 children_by_parent <- split(ns,vapply(ns,function(n){
  parent <- n$NodeParams$parent
  if(is.null(parent))root else .de_key(parent)
 },character(1)))
 edges_by_parent <- split(es,vapply(es,function(e)first(edgeparent(e),root),character(1)))
 contents <- function(parent=root){
  origin <- if(identical(parent,root))c(minx,miny) else world[[parent]]
  children <- children_by_parent[[parent]];edges <- edges_by_parent[[parent]]
  result <- character(length(children)+length(edges))
  for(i in seq_along(children)){
   n <- children[[i]];k <- .de_key(n$id);g <- n$NodeParams;xy <- position(n)-origin
   mapping[[length(mapping)+1L]] <<- list(kind='node',id=n$id,object=ids[[k]])
   if(g$shape=='group'||length(sections(n))){
    container <- nextid();mapping[[length(mapping)+1L]] <<- list(kind=if(g$shape=='group')'group' else 'content-group',id=n$id,object=container)
    xf <- paste0('<a:xfrm><a:off x="',emu(xy[1]),'" y="',emu(xy[2]),'"/><a:ext cx="',emu(g$width),'" cy="',emu(g$height),'"/><a:chOff x="0" y="0"/><a:chExt cx="',emu(g$width),'" cy="',emu(g$height),'"/></a:xfrm>')
    result[i] <- paste0('<p:grpSp>',nv('grpSp',container,paste0('DE group ',k)),'<p:grpSpPr>',xf,'</p:grpSpPr>',shape(n,0,0,ids[[k]],g$shape=='group'),if(g$shape=='group')contents(k) else '','</p:grpSp>')
   }else result[i] <- shape(n,xy[1],xy[2],ids[[k]])
  }
  for(i in seq_along(edges))result[length(children)+i] <- edge(edges[[i]],origin)
  paste0(result,collapse='')
 }
 body <- contents();header <- '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';a <- 'http://schemas.openxmlformats.org/drawingml/2006/main';p <- 'http://schemas.openxmlformats.org/presentationml/2006/main';r <- 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
 parts[['ppt/slides/slide1.xml']] <- paste0(header,'<p:sld xmlns:a="',a,'" xmlns:r="',r,'" xmlns:p="',p,'"><p:cSld name="',esc(d$title),'"><p:bg><p:bgPr>',fill(theme$background),'<a:effectLst/></p:bgPr></p:bg><p:spTree>',nv('grpSp',1,''),'<p:grpSpPr/>',body,'</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>')
 parts[['ppt/presentation.xml']] <- paste0(header,'<p:presentation xmlns:a="',a,'" xmlns:r="',r,'" xmlns:p="',p,'"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst><p:sldId id="256" r:id="rId2"/></p:sldIdLst><p:sldSz cx="',emu(w),'" cy="',emu(h),'" type="custom"/><p:notesSz cx="6858000" cy="9144000"/><p:custDataLst><p:custData r:id="rId3"/></p:custDataLst></p:presentation>')
 payload <- list(document=d,objects=mapping,units='diagram pixels at 96dpi; 9525 EMU/pixel',limitations='PowerPoint edits are not imported; native connector routing/font metrics may differ; edge labels independent; representable orthogonal routes use editable presets or attached connector chains; other pins stay in the companion; unsupported shape port offsets may use native midpoint sites')
 parts[['customXml/item1.xml']] <- paste0(header,'<diagramengine xmlns="https://diagramengine.local/pptx/v1">',esc(.de_json(payload)),'</diagramengine>')
 overrides <- c('/ppt/presentation.xml','/ppt/slideMasters/slideMaster1.xml','/ppt/slideLayouts/slideLayout1.xml','/ppt/slides/slide1.xml','/ppt/theme/theme1.xml');types <- paste0('application/vnd.openxmlformats-officedocument.presentationml.',c('presentation','slideMaster','slideLayout','slide','theme'),'+xml');types[1] <- 'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml';types[5] <- 'application/vnd.openxmlformats-officedocument.theme+xml'
 overrides <- c(overrides,'/customXml/itemProps1.xml');types <- c(types,'application/vnd.openxmlformats-officedocument.customXmlProperties+xml')
 parts[['[Content_Types].xml']] <- paste0(header,'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>',paste0('<Override PartName="',overrides,'" ContentType="',types,'"/>',collapse=''),'</Types>')
 for(rid in names(media)){v <- media[[rid]];parts[[paste0('ppt/media/',v$name)]] <- v$data;parts[['ppt/slides/_rels/slide1.xml.rels']] <- sub('</Relationships>',paste0('<Relationship Id="',rid,'" Type="',r,'/image" Target="../media/',v$name,'"/></Relationships>'),parts[['ppt/slides/_rels/slide1.xml.rels']],fixed=TRUE)}
 temp <- tempfile('diagramengine-pptx-');dir.create(temp);on.exit(unlink(temp,recursive=TRUE),add=TRUE)
 for(name in names(parts)){f <- file.path(temp,name);dir.create(dirname(f),recursive=TRUE,showWarnings=FALSE);writeBin(if(is.raw(parts[[name]]))parts[[name]] else charToRaw(enc2utf8(parts[[name]])),f)}
 destination <- file.path(normalizePath(dirname(path),winslash="/",mustWork=TRUE),basename(path))
 zip::zipr(destination,files=names(parts),root=temp,mode="mirror",include_directories=FALSE);invisible(path)
}
