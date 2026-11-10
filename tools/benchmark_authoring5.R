library(DiagramEngine)
a <- commandArgs(TRUE);out <- a[[1]];dir.create(out,recursive=TRUE,showWarnings=FALSE);results <- list()
for(count in c(50L,250L,1000L)){
 t <- system.time({ns <- lapply(0:(count-1),function(i)Node(paste0('n',i),paste('Supplied node',i),NodeParams=NodeParams(x=(i%%20)*220,y=(i%/%20)*110),metadata=list(value=1+2^-52,quantity='-0')));es <- lapply(Filter(function(i)(i+1)%%20!=0,0:(count-2)),function(i)Edge(paste0('e',i),paste0('n',i),paste0('n',i+1)));d <- Diagram(ns,es,id=paste0('benchmark-',count),EditorParams=EditorParams(inspector=FALSE,height=700))})[['elapsed']]
 before <- serialize(d,NULL);h <- system.time(Export(d,file.path(out,paste0(count,'.html'))))[['elapsed']]
 u <- system.time({z <- d;for(i in 0:19)z <- Update(z,target='n25',label=paste('Updated',i))})[['elapsed']]
 s <- system.time(Save(z,file.path(out,paste0(count,'.json'))))[['elapsed']];o <- system.time(back <- Open(file.path(out,paste0(count,'.json'))))[['elapsed']]
 stopifnot(identical(before,serialize(d,NULL)),isTRUE(all.equal(back,z,tolerance=0,check.attributes=FALSE)),identical(z$edges,d$edges));for(i in seq_along(d$nodes))if(d$nodes[[i]]$id!='n25')stopifnot(identical(d$nodes[[i]],z$nodes[[i]]))
 results[[length(results)+1L]] <- list(nodes=count,edges=length(d$edges),construct=t,html=h,updates20=u,save=s,open=o,nativeExact=TRUE)
}
jsonlite::write_json(results,file.path(out,'timing.json'),auto_unbox=TRUE,pretty=TRUE);print(results)
