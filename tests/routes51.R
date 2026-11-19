library(DiagramEngine)
out <- Sys.getenv('DIAGRAMENGINE_EVIDENCE');stopifnot(dir.exists(out))
fixtures <- list(list('LR',c(400,20),c(20,20)),list('RL',c(20,20),c(400,20)),list('TB',c(20,400),c(20,20)),list('BT',c(20,20),c(20,400)),list('TB',c(220,400),c(20,20)),list('BT',c(20,20),c(220,400)))
for(i in seq_along(fixtures)){
 f <- fixtures[[i]];d <- Diagram(list(Node('a',NodeParams=NodeParams(x=f[[2]][1],y=f[[2]][2])),Node('b',NodeParams=NodeParams(x=f[[3]][1],y=f[[3]][2]))),list(Edge('e','a','b',EdgeParams=EdgeParams(routing='orthogonal'))),LayoutParams=LayoutParams(direction=f[[1]]));before <- serialize(d,NULL);path <- file.path(out,paste0('route51-r-',i,'.pptx'));Export(d,path)
 con <- unz(path,'ppt/slides/slide1.xml');open(con);x <- paste(readLines(con,warn=FALSE),collapse='');close(con);stopifnot(grepl('prst="bentConnector5"',x,fixed=TRUE),grepl('name="adj1" fmla="val -',x,fixed=TRUE),identical(before,serialize(d,NULL)))
 Save(d,file.path(out,paste0('route51-r-',i,'.json')))
}
cat('6 extended native route R cases passed\n')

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
