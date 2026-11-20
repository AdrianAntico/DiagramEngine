library(DiagramEngine)
out <- Sys.getenv('DIAGRAMENGINE_EVIDENCE');stopifnot(dir.exists(out))
sites <- list(LR=c(3L,1L),RL=c(1L,3L),TB=c(2L,0L),BT=c(0L,2L))
for(direction in names(sites))for(blocked in c(FALSE,TRUE)){
 horizontal <- direction %in% c('LR','RL')
 card <- function(id,primary,cross){
  if(direction %in% c('RL','BT'))primary <- 500-primary
  point <- if(horizontal)c(primary,cross) else c(cross,primary)
  Node(id,as.character(id),NodeParams=NodeParams(x=point[1],y=point[2],width=100,height=60))
 }
 nodes <- list(card(1L,500,240),card('1',0,0),card('Intermediate module',220,if(blocked)120 else 500))
 edge <- Edge('dependency',1L,'1',EdgeParams=EdgeParams(routing='orthogonal'),metadata=list(signed=-0.0,ulp=1.0000000000000002))
 doc <- Diagram(nodes,list(edge),LayoutParams=LayoutParams(direction=direction))
 before <- serialize(doc,NULL);path <- file.path(out,paste0('backward-',direction,'-',blocked,'-r.pptx'))
 Export(doc,path)
 con <- unz(path,'ppt/slides/slide1.xml');open(con);x <- paste(readLines(con,warn=FALSE),collapse='');close(con)
 guides <- regmatches(x,gregexpr('name="adj[1-3]" fmla="val [-0-9]+"',x))[[1L]]
 values <- as.numeric(sub('.*val ([-0-9]+)"','\\1',guides))
 stopifnot(length(values)==3L,values[1]<0,values[3]>100000,
           grepl('prst="bentConnector5"',x,fixed=TRUE),
           grepl(sprintf('<a:stCxn id="2" idx="%d"/>',sites[[direction]][1L]),x,fixed=TRUE),
           grepl(sprintf('<a:endCxn id="3" idx="%d"/>',sites[[direction]][2L]),x,fixed=TRUE),
           !grepl('<p:pic>',x,fixed=TRUE),identical(before,serialize(doc,NULL)),
           1/doc$edges[[1L]]$metadata$signed==-Inf,doc$edges[[1L]]$metadata$ulp==1.0000000000000002)
 if(blocked){
  middle_cross <- if(horizontal)270 else 290
  middle_cross <- middle_cross-240*values[2]/100000
  stopifnot(middle_cross<=112||middle_cross>=if(horizontal)188 else 228)
 }else stopifnot(values[2]==50000)
}
cat('8 native backward obstacle R cases passed\n')

fixtures <- list(list('LR',c(400,20),c(20,20)),list('RL',c(20,20),c(400,20)),list('TB',c(20,400),c(20,20)),list('BT',c(20,20),c(20,400)),list('TB',c(220,400),c(20,20)),list('BT',c(20,20),c(220,400)))
for(i in seq_along(fixtures)){
 f <- fixtures[[i]];d <- Diagram(list(Node('a',NodeParams=NodeParams(x=f[[2]][1],y=f[[2]][2])),Node('b',NodeParams=NodeParams(x=f[[3]][1],y=f[[3]][2]))),list(Edge('e','a','b',EdgeParams=EdgeParams(routing='orthogonal'))),LayoutParams=LayoutParams(direction=f[[1]]));before <- serialize(d,NULL);path <- file.path(out,paste0('route51-r-',i,'.pptx'));Export(d,path)
 con <- unz(path,'ppt/slides/slide1.xml');open(con);x <- paste(readLines(con,warn=FALSE),collapse='');close(con);stopifnot(grepl('prst="bentConnector5"',x,fixed=TRUE),grepl('name="adj1" fmla="val -',x,fixed=TRUE),identical(before,serialize(d,NULL)))
 Save(d,file.path(out,paste0('route51-r-',i,'.json')))
}
cat('6 extended native route R cases passed\n')

nodes <- list(Node(1L,"Prepare",NodeParams(x=0,y=0,width=110,height=60),
                   ports=list(Port("exit",side="right",offset=.4))),
              Node("1","Validate",NodeParams(x=500,y=350,width=110,height=60),
                   ports=list(Port("enter",side="left",offset=.6))),
              Node("upper",NodeParams=NodeParams(x=200,y=0,width=240,height=70)),
              Node("lower",NodeParams=NodeParams(x=150,y=345,width=230,height=70)))
e <- Edge(1L,1L,"1","Reviewed route",EdgeParams(routing="orthogonal",source_port="exit",target_port="enter"),
          metadata=list(signed=-0.0))
d <- Diagram(nodes,list(e));before <- serialize(d,NULL)
path <- file.path(out,"office-obstacle-elbow-r.pptx");Export(d,path)
con <- unz(path,"ppt/slides/slide1.xml");open(con);x <- paste(readLines(con,warn=FALSE),collapse="");close(con)
stopifnot(grepl('prst="bentConnector5"',x,fixed=TRUE),
          grepl('<a:stCxn id="2" idx="4"/>',x,fixed=TRUE),grepl('<a:endCxn id="3" idx="4"/>',x,fixed=TRUE),
          identical(before,serialize(d,NULL)),1/d$edges[[1L]]$metadata$signed==-Inf)

label <- "github.com/prometheus/client_golang"
font <- NodeStyleParams(font_family="Arial",font_size=18,font_weight=700)
nodes <- list(Node("wrap",label,NodeParams(x=0,y=0,width=318,height=75),font),
              Node("wide",label,NodeParams(x=400,y=0,width=550,height=75),font))
d <- Diagram(nodes);before <- serialize(d,NULL)
path <- file.path(out,"native-path-label-r.pptx");Export(d,path)
con <- unz(path,"ppt/slides/slide1.xml");open(con);x <- paste(readLines(con,warn=FALSE),collapse="");close(con)
stopifnot(lengths(regmatches(x,gregexpr("<a:br/>",x,fixed=TRUE)))==1L,
          grepl("github.com/prometheus/</a:t></a:r><a:br/>",x,fixed=TRUE),
          grepl(paste0(label,"</a:t>"),x,fixed=TRUE),identical(before,serialize(d,NULL)))

right <- list(Port("right",side="right"))
nodes <- list(Node("source",NodeParams=NodeParams(x=5216,y=0,width=100,height=60),ports=right),
              Node("target",NodeParams=NodeParams(x=5200,y=140,width=100,height=60),ports=right),
              Node("context",NodeParams=NodeParams(x=0,y=0,width=100,height=60)))
edge <- Edge("loop-back","source","target",EdgeParams=EdgeParams(routing="orthogonal",source_port="right",target_port="right"))
path <- file.path(out,"maximum-native-frame-r.pptx");Export(Diagram(nodes,list(edge)),path)
con <- unz(path,"ppt/presentation.xml");open(con);x <- paste(readLines(con,warn=FALSE),collapse="");close(con)
stopifnot(grepl('<p:sldSz cx="51206400"',x,fixed=TRUE))

for(vertical in c(FALSE,TRUE)){
 project <- function(x,y)if(vertical)c(y,x) else c(x,y)
 card <- function(id,x,y,side){
  p <- project(x,y)
  Node(id,as.character(id),NodeParams(x=p[1],y=p[2],width=100,height=100),
       ports=list(Port("terminal",side=side,offset=.4)))
 }
 nodes <- list(card(1L,0,0,if(vertical)"bottom" else "right"),
               card("1",680,0,if(vertical)"top" else "left"))
 pins <- list(project(190,40),project(190,-82),project(590,-82),project(590,40))
 edge <- Edge("review",1L,"1","Approved route",EdgeParams(routing="straight",
              source_port="terminal",target_port="terminal",waypoints=pins),
              metadata=list(signed=-0.0,ulp=1.0000000000000002))
 d <- Diagram(nodes,list(edge)); before <- serialize(d,NULL)
 path <- file.path(out,paste0("authored-baseline-elbow-",vertical,"-r.pptx"));Export(d,path)
 con <- unz(path,"ppt/slides/slide1.xml");open(con);x <- paste(readLines(con,warn=FALSE),collapse="");close(con)
 stopifnot(grepl('prst="bentConnector5"',x,fixed=TRUE),
           grepl('name="adj2" fmla="val -48800000"',x,fixed=TRUE),
           grepl('<a:stCxn id="2" idx="4"/>',x,fixed=TRUE),grepl('<a:endCxn id="3" idx="4"/>',x,fixed=TRUE),
           identical(before,serialize(d,NULL)),1/d$edges[[1L]]$metadata$signed==-Inf)
}

nodes <- list(Node(1L,"Prepare",NodeParams(x=0,y=200,width=120,height=80),
                   ports=list(Port("send",side="right",direction="output"))),
              Node("1","Verify",NodeParams(x=600,y=200,width=120,height=80),
                   ports=list(Port("receive",side="left",direction="input"))),
              Node("top","Observe",NodeParams(x=300,y=0,width=120,height=80),
                   ports=list(Port("down",side="bottom",direction="output"))),
              Node("bottom","Record",NodeParams(x=300,y=480,width=120,height=80),
                   ports=list(Port("up",side="top",direction="input"))))
edges <- list(Edge(1L,1L,"1","Prepared sample payload",
                   EdgeParams(routing="orthogonal",source_port="send",target_port="receive"),
                   metadata=list(signed=-0.0,ulp=1.0000000000000002)),
              Edge("1","top","bottom",EdgeStyleParams=EdgeStyleParams(width=8),
                   EdgeParams=EdgeParams(routing="orthogonal",source_port="down",target_port="up")))
d <- Diagram(nodes,edges,id="route-refinement",metadata=list(author=list("review",1L,"1")))
before <- serialize(d,NULL)
report <- ReviewRoutes(d)
pair <- report$intersections$pairs[[1L]]
stopifnot(identical(pair$ids,list(1L,"1")),identical(pair$points,list(list(x=360L,y=240L))),
          identical(report$captions$footprints,"estimated"),
          identical(report$captions$problems[[1L]]$connections,list("1")))
proposal <- SeparateCaptions(d,list(1L));edited <- proposal$document
stopifnot(proposal$moved==1L,proposal$remaining==0L,proposal$routeReviewComplete,
          !length(ReviewRoutes(edited)$captions$problems),identical(ReviewRoutes(edited)$routes,report$routes),
          identical(before,serialize(d,NULL)),1/edited$edges[[1L]]$metadata$signed == -Inf,
          edited$edges[[1L]]$metadata$ulp==1.0000000000000002)
path <- file.path(out,"reviewed-caption-r.json")
Save(edited,path)
stopifnot(isTRUE(all.equal(Open(path),edited,tolerance=0)),
          SeparateCaptions(path,list(1L))$moved==0L,
          all(c("ReviewRoutes","SeparateCaptions") %in% names(Discover())))
cat('Installed R route review and caption refinement passed\n')

nodes <- list(Node("hub","Fan out",NodeParams(x=0,y=200,width=120,height=80),
                   ports=list(Port("channel-1",side="right",offset=0.3,direction="output"))),
              Node("upper","Upper",NodeParams(x=600,y=0,width=120,height=80)),
              Node("middle","Middle",NodeParams(x=600,y=200,width=120,height=80)),
              Node("lower","Lower",NodeParams(x=600,y=400,width=120,height=80)))
edges <- list(Edge(1L,"hub","upper",EdgeParams=EdgeParams(routing="orthogonal")),
              Edge("reserved","hub","middle",EdgeParams=EdgeParams(routing="orthogonal",source_port="channel-1")),
              Edge("1","hub","lower",EdgeParams=EdgeParams(routing="orthogonal"),
                   metadata=list(signed=-0.0,precise=1.0000000000000002)))
d <- Diagram(nodes,edges,id="channel-witness")
before <- serialize(d,NULL)
proposal <- SeparateChannels(d,list(1L,"1")); edited <- proposal$document
stopifnot(proposal$status=="improved",proposal$before$sharedPairs==1L,proposal$after$sharedPairs==0L,
          proposal$before$sharedInk==256L,proposal$after$sharedInk==0L,
          identical(ReviewRoutes(d)$routes[[2L]],ReviewRoutes(edited)$routes[[2L]]),
          isTRUE(all.equal(d$edges[[2L]],edited$edges[[2L]],tolerance=0)),
          isTRUE(all.equal(d$nodes[[1L]]$ports[[1L]],edited$nodes[[1L]]$ports[[1L]],tolerance=0)),
          identical(before,serialize(d,NULL)),1/edited$edges[[3L]]$metadata$signed==-Inf,
          edited$edges[[3L]]$metadata$precise==1.0000000000000002)
Save(edited,file.path(out,"separated-channels-r.json"))
stopifnot(SeparateChannels(edited,list(1L,"1"))$status=="unchanged",
          "SeparateChannels" %in% names(Discover()))
cat('Installed R guarded channel proposal passed\n')
