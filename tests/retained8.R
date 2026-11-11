.libPaths(c(Sys.getenv("DIAGRAMENGINE_R_LIBRARY"),.libPaths()));library(DiagramEngine)
refuse <- function(x)stopifnot(inherits(tryCatch({force(x);NULL},error=identity),"error"))
bits <- function(x)writeBin(x,raw(),size=8)
d <- Diagram(list(Node(1,"A",ports=list(Port("out",direction="output",value_type="X",max_connections=1)),metadata=list(ulp=1.0000000000000002,zero=-0)),Node("1","B",ports=list(Port("in",direction="input",value_type="X")))),list(Edge("e",1,"1",EdgeParams=EdgeParams(source_port="out",target_port="in"))),id="retained8")
original <- serialize(d,NULL)
stringEdit <- Update(d,"1",label="String only")
numericEdit <- Update(d,1L,label="Number only")
stopifnot(stringEdit$nodes[[1]]$label=="A",stringEdit$nodes[[2]]$label=="String only",
          numericEdit$nodes[[1]]$label=="Number only",numericEdit$nodes[[2]]$label=="B",
          identical(numericEdit$edges,d$edges))
for(i in 1:20){nextValue <- Update(d,1,label=paste("Label",i));stopifnot(identical(serialize(d,NULL),original),identical(bits(nextValue$nodes[[1]]$metadata$ulp),bits(d$nodes[[1]]$metadata$ulp)),identical(bits(nextValue$nodes[[1]]$metadata$zero),bits(-0)));stopifnot(identical(Open(nextValue),nextValue))}
# Every externally changed value must leave the fast path and receive full checks.
mutations <- list(
 function(x){x$nodes[[2]]$id <- 1;x},function(x){x$edges[[1]]$target <- "absent";x},
 function(x){x$nodes[[1]]$metadata$bad <- NaN;x},function(x){x$nodes[[1]]$metadata$bad <- new.env();x},
 function(x){x$nodes[[1]]$ports[[1]]$max_connections <- 0;x},
 function(x){x$nodes[[2]]$ports[[1]]$value_type <- "Y";x},
 function(x){x$nodes[[1]]$NodeParams$parent <- "1";x},
 function(x){x$nodes[[1]]$NodeStyleParams$font_size <- -10;x},
 function(x){x$nodes[[1]]$label <- NA_character_;x},function(x){class(x) <- "forged";x})
for(change in mutations){Open(d);refuse(Open(change(d)));stopifnot(identical(serialize(d,NULL),original))}
# data.table deliberately provides by-reference attribute mutation; no shared
# list reference may function as a validation certificate.
Open(d);data.table::setattr(d$nodes[[1]]$metadata,"class","forged");refuse(Open(d))
data.table::setattr(d$nodes[[1]]$metadata,"class",NULL);stopifnot(identical(serialize(d,NULL),original))
# Repeated styles differ after explicit caller edits; memoization is exact.
nextValue <- Update(d,"1",NodeStyleParams=NodeStyleParams(fill="#abcdef"),metadata=list(zero=0,ulp=1.0000000000000002,text=intToUtf8(955)))
path <- file.path(Sys.getenv("DIAGRAMENGINE_EVIDENCE"),"retained8.json");Save(nextValue,path);back <- Open(path)
stopifnot(identical(bits(back$nodes[[1]]$metadata$zero),bits(-0)),identical(bits(back$nodes[[2]]$metadata$zero),bits(0)),identical(bits(back$nodes[[2]]$metadata$ulp),bits(1.0000000000000002)),back$nodes[[2]]$NodeStyleParams$fill=="#abcdef",isTRUE(all.equal(back,nextValue,tolerance=0)))
cat("Exact bounded R validation reuse, mutation refusals, caller isolation, signed zero/ULP, changed styles and Save/Open PASS\n")

# Inspect, Open, Update and construction must detach caller-owned native lists.
base <- Diagram(list(Node("n",metadata=list(table=list(field="kept",value=1)))),id="isolated8")
original <- serialize(base,NULL)
for(value in list(Inspect(base)$document,Open(base),Update(base,"n",label="Edited"),Diagram(base$nodes,id="isolated8"))){
 data.table::setDT(value$nodes[[1]]$metadata$table)
 value$nodes[[1]]$metadata$table[,value:=Inf]
 data.table::setattr(value$nodes[[1]]$metadata$table,"class",NULL)
 refuse(Open(value));stopifnot(identical(serialize(base,NULL),original),Inspect(base,"n")$metadata$table$value==1)
}
cat("Detached canonical values withstand data.table by-reference mutation PASS\n")

for(kind in c("node","edge")){
 supplied <- list(table=list(field="kept",value=1))
 item <- if(kind=="node")Node("isolated",metadata=supplied) else Edge("isolated","a","b",metadata=supplied)
 before <- serialize(item,NULL);data.table::setDT(supplied$table);supplied$table[,value:=Inf];data.table::setattr(supplied$table,"class",NULL)
 stopifnot(identical(before,serialize(item,NULL)),item$metadata$table$value==1)
}
cat("Node and Edge detach supplied nested metadata PASS\n")
