library(DiagramEngine)
out <- Sys.getenv('DIAGRAMENGINE_EVIDENCE');stopifnot(dir.exists(out))
checks <- 0L
for(direction in c('LR','RL'))for(routing in c('orthogonal','straight','curve')){
 xs <- if(direction=='LR')c(400,20)else c(20,400)
 d <- Diagram(list(Node('a',NodeParams=NodeParams(x=xs[1],y=20)),Node('b',NodeParams=NodeParams(x=xs[2],y=240))),list(Edge('e','a','b',EdgeParams=EdgeParams(routing=routing))),LayoutParams=LayoutParams(direction=direction))
 original <- serialize(d,NULL);path <- file.path(out,paste0('routes5-',direction,'-',routing,'.pptx'));Export(d,path)
 con <- unz(path,'ppt/slides/slide1.xml');open(con);xml <- paste(readLines(con,warn=FALSE),collapse='');close(con)
 preset <- switch(routing,orthogonal='bentConnector5',straight='line',curve='curvedConnector5')
 stopifnot(grepl(paste0('prst="',preset,'"'),xml,fixed=TRUE),identical(serialize(d,NULL),original))
 if(routing %in% c('orthogonal','curve'))stopifnot(grepl('name="adj1" fmla="val -',xml,fixed=TRUE),grepl('name="adj3"',xml,fixed=TRUE))
 checks <- checks+1L
}
cat(checks,'native route R cases passed\n')
