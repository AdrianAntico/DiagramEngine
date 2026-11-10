.libPaths(c(Sys.getenv("DIAGRAMENGINE_R_LIBRARY"),.libPaths()));library(DiagramEngine)
refuse <- function(x)stopifnot(inherits(tryCatch({force(x);NULL},error=identity),"error"))
bits <- function(x)writeBin(x,raw(),size=8)
d <- Diagram(list(Node(1,"A",ports=list(Port("out",direction="output",value_type="X",max_connections=1)),metadata=list(ulp=1.0000000000000002,zero=-0)),Node("1","B",ports=list(Port("in",direction="input",value_type="X")))),list(Edge("e",1,"1",EdgeParams=EdgeParams(source_port="out",target_port="in"))),id="retained8")
original <- serialize(d,NULL)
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
