.libPaths(c(Sys.getenv("DIAGRAMENGINE_R_LIBRARY"),.libPaths()));library(DiagramEngine)
refuse <- function(expr)stopifnot(inherits(tryCatch({force(expr);NULL},error=identity),"error"))
d <- Diagram(list(Node(1,"Producer",ports=list(Port("out",direction="output",value_type="Observation",max_connections=1)),metadata=list(ulp=1.0000000000000002,zero="-0")),Node("1","Consumer",NodeContentParams=NodeContentParams(kind="uml-component",details="Prepared input"),ports=list(Port("in",side="left",direction="input",value_type="Observation",max_connections=1)))),list(Edge("link",1,"1",EdgeParams=EdgeParams(source_port="out",target_port="in"))),id="ports7")
original <- serialize(d,NULL)
for(id in list("missing",2)) {
 bad <- d
 bad$edges[[1]]$target <- id
 problem <- tryCatch(Open(bad),error=conditionMessage)
 expected <- if(is.character(id)) '"missing"' else '2'
 stopifnot(grepl(paste0('edge "link" target ',expected,' does not identify a node'),problem,fixed=TRUE))
}
for(mode in c("concise","complete")){env <- new.env();eval(parse(text=Code(d,mode=mode)),env);stopifnot(isTRUE(all.equal(d,env$diagram,tolerance=0,check.attributes=FALSE)))}
path <- file.path(Sys.getenv("DIAGRAMENGINE_EVIDENCE"),"ports-r.json");Save(d,path);stopifnot(isTRUE(all.equal(Open(path),d,tolerance=0,check.attributes=FALSE)))
Export(d,sub("json$","html",path));Export(d,sub("json$","pptx",path))
bad <- d;bad$nodes[[2]]$ports[[1]]$value_type <- "Other";refuse(Open(bad))
bad <- d;bad$nodes[[2]]$ports[[1]]$max_connections <- 0;refuse(Open(bad))
bad <- d;bad$edges[[2]] <- Edge("second",1,"1",EdgeParams=EdgeParams(source_port="out",target_port="in"));refuse(Open(bad))
untyped <- d;untyped$edges[[2]] <- Edge("default",1,"1");stopifnot(length(Open(untyped)$edges)==2L,identical(serialize(d,NULL),original))
rows <- data.table::data.table(id=c("a","b"),label=c("Producer","Consumer"),kind=c("service","uml-component"),ports=list(list(list(id="out",direction="output",value_type="Observation",max_connections=1)),list(list(id="in",direction="input",value_type="Observation",max_connections=1))),supplied=c(1.0000000000000002,0.0000000000000002))
edges <- data.table::data.table(id="e",source="a",target="b",source_port="out",target_port="in",routing="orthogonal",supplied=1.0000000000000002)
prepared <- Diagram(rows,edges,id="prepared-ports7");stopifnot(prepared$nodes[[1]]$metadata$supplied==1.0000000000000002,prepared$edges[[1]]$EdgeParams$source_port=="out",prepared$nodes[[2]]$ports[[1]]$value_type=="Observation",!"ports" %in% names(prepared$nodes[[1]]$metadata))
old <- d;old$version <- 4L;for(i in seq_along(old$nodes))for(j in seq_along(old$nodes[[i]]$ports)){old$nodes[[i]]$ports[[j]]$value_type <- NULL;old$nodes[[i]]$ports[[j]]$max_connections <- NULL};before <- serialize(old,NULL);current <- Open(old);stopifnot(current$version==5L,identical(serialize(old,NULL),before),is.null(current$nodes[[1]]$ports[[1]]$max_connections))
cat("Declared port types/capacities, untyped attachments, prepared data.table, exact reconstruction, exports and v4 upgrade PASS\n")
