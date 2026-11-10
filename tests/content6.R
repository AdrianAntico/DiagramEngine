.libPaths(c(Sys.getenv("DIAGRAMENGINE_R_LIBRARY"),.libPaths()));library(DiagramEngine)
e <- Sys.getenv("DIAGRAMENGINE_EVIDENCE")
d <- Diagram(list(
 Node("order","Order",NodeContentParams=NodeContentParams(kind="uml-class",details="+ id: supplied string\n+ amount: binary64",footer="+ approve(): Decision",stereotype="domain"),metadata=list(ulp=1.0000000000000002)),
 Node("entity","PreparedObservation",NodeContentParams=NodeContentParams(kind="erd-entity",details="PK observation_id\nFK batch_id",footer="quantity: supplied decimal string")),
 Node("service","Review service",NodeContentParams=NodeContentParams(kind="service",details="Explicit supplied dependencies",stereotype="component"))),
 list(Edge("uses","order","service","uses",EdgeParams=EdgeParams(routing="orthogonal"))),id="technical-content-6",title="Typed technical content \u03bb",LayoutParams=LayoutParams(algorithm="elk-layered"),metadata=list(scope="Illustrative supplied technical structure; no inferred science"))
d <- Arrange(d);python <- Open(file.path(e,"technical-python.json"));stopifnot(isTRUE(all.equal(d,python,tolerance=0,check.attributes=FALSE)))
for(mode in c("concise","complete")){env <- new.env();eval(parse(text=Code(d,mode=mode)),env);stopifnot(isTRUE(all.equal(env$diagram,d,tolerance=0,check.attributes=FALSE)))}
for(format in c("mermaid","dot","drawio")){path <- file.path(e,paste0("technical-r.",format));Export(d,path,format=format);stopifnot(isTRUE(all.equal(Import(path),d,tolerance=0,check.attributes=FALSE)));parsed <- Import(path,preserve=FALSE);stopifnot(length(parsed$nodes)==3L,length(parsed$edges)==1L)}
refuse <- function(expr)stopifnot(inherits(tryCatch({force(expr);NULL},error=identity),"error"))
refuse(Diagram(list(Node("bad",NodeContentParams=NodeContentParams(details="hidden")))))
flow <- Diagram(list(Node("start",NodeContentParams=NodeContentParams(kind="bpmn-start")),Node("end",NodeContentParams=NodeContentParams(kind="bpmn-end"))),list(Edge("ok","start","end")))
refuse(Update(flow,"start",NodeContentParams=NodeContentParams(kind="bpmn-end")))
Save(d,file.path(e,"technical-r.json"));Export(d,file.path(e,"technical-r.html"));Export(d,file.path(e,"technical-r.pptx"))
cat("Installed R technical content: exact Python parity, both code modes, three interchange formats, semantic refusals and native PPTX PASS\n")

rows <- data.table::data.table(id=c("a","b"),label=c("Observation","Service"),kind=c("erd-entity","service"),details=c("PK observation_id","Explicit dependencies"),supplied=c(1.0000000000000002,0.0000000000000002))
prepared <- Diagram(rows,id="prepared-technical");stopifnot(prepared$nodes[[1]]$NodeContentParams$kind=="erd-entity",prepared$nodes[[1]]$NodeContentParams$details=="PK observation_id",prepared$nodes[[1]]$metadata$supplied==1.0000000000000002,prepared$nodes[[2]]$metadata$supplied==0.0000000000000002,!"kind" %in% names(prepared$nodes[[1]]$metadata))
