args <- commandArgs(TRUE);.libPaths(c(args[[1]],.libPaths()));library(DiagramEngine);library(data.table)
base <- args[[2]];out <- args[[3]];dir.create(out,showWarnings=FALSE);results <- list()
for(size in c(50,250,1000,5000)){
 d <- Open(file.path(base,paste0(size,"-1.json")))
 nodes <- rbindlist(lapply(d$nodes,function(n)c(list(id=n$id,label=n$label),Filter(Negate(is.null),n$NodeParams),n$NodeContentParams,list(ports=list(n$ports),metadata=list(n$metadata)))),fill=TRUE)
 edges <- rbindlist(lapply(d$edges,function(e)c(list(id=e$id,source=e$source,target=e$target,label=e$label),Filter(Negate(is.null),e$EdgeParams),list(metadata=list(e$metadata)))),fill=TRUE)
 configs <- setNames(lapply(c("ThemeParams","LayoutParams","EditorParams","InteractionParams","ViewportParams"),function(name)do.call(getExportedValue("DiagramEngine",name),d[[name]])),c("ThemeParams","LayoutParams","EditorParams","InteractionParams","ViewportParams"));times <- numeric()
 for(repeatIndex in 1:3){start <- proc.time()[["elapsed"]];current <- do.call(Diagram,c(list(nodes=nodes,edges=edges,id=d$id,title=d$title,metadata=d$metadata),configs));times <- c(times,proc.time()[["elapsed"]]-start);stopifnot(isTRUE(all.equal(current,d,tolerance=0,check.attributes=FALSE)))}
 start <- proc.time()[["elapsed"]];for(i in 0:19)current <- Update(current,"n25",label=paste("Host edit",i));updates <- proc.time()[["elapsed"]]-start
 restored <- current;restored$nodes[[26]]$label <- d$nodes[[26]]$label;stopifnot(isTRUE(all.equal(restored,d,tolerance=0,check.attributes=FALSE)))
 start <- proc.time()[["elapsed"]];Export(current,file.path(out,paste0("r-",size,".html")));html <- proc.time()[["elapsed"]]-start
 results[[length(results)+1L]] <- list(nodes=size,edges=length(d$edges),constructFromDataTableSeconds=times,constructMedianSeconds=median(times),hostUpdates20Seconds=updates,standaloneHTMLSeconds=html,exactSourceAndCompanions=TRUE,scope="Host model/serialization; no browser paint or total authoring-time claim")
 cat("nodes",size,"construct",median(times),"updates20",updates,"html",html,"\n");flush.console()
}
jsonlite::write_json(results,file.path(out,"R-HOST.json"),pretty=TRUE,auto_unbox=TRUE,digits=17)
