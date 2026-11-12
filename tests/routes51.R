library(DiagramEngine)
out <- Sys.getenv('DIAGRAMENGINE_EVIDENCE');stopifnot(dir.exists(out))
fixtures <- list(list('LR',c(400,20),c(20,20)),list('RL',c(20,20),c(400,20)),list('TB',c(20,400),c(20,20)),list('BT',c(20,20),c(20,400)),list('TB',c(220,400),c(20,20)),list('BT',c(20,20),c(220,400)))
for(i in seq_along(fixtures)){
 f <- fixtures[[i]];d <- Diagram(list(Node('a',NodeParams=NodeParams(x=f[[2]][1],y=f[[2]][2])),Node('b',NodeParams=NodeParams(x=f[[3]][1],y=f[[3]][2]))),list(Edge('e','a','b',EdgeParams=EdgeParams(routing='orthogonal'))),LayoutParams=LayoutParams(direction=f[[1]]));before <- serialize(d,NULL);path <- file.path(out,paste0('route51-r-',i,'.pptx'));Export(d,path)
 con <- unz(path,'ppt/slides/slide1.xml');open(con);x <- paste(readLines(con,warn=FALSE),collapse='');close(con);stopifnot(grepl('prst="bentConnector5"',x,fixed=TRUE),grepl('name="adj1" fmla="val -',x,fixed=TRUE),identical(before,serialize(d,NULL)))
 Save(d,file.path(out,paste0('route51-r-',i,'.json')))
}
cat('6 extended native route R cases passed\n')
