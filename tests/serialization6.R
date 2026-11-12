.libPaths(c(Sys.getenv("DIAGRAMENGINE_R_LIBRARY"),.libPaths()));library(DiagramEngine)
e <- Sys.getenv("DIAGRAMENGINE_EVIDENCE");long <- paste(rep(intToUtf8(0x03bb),5000),collapse="")
d <- Diagram(list(Node("unicode","Unicode serialization")),id="long-unicode",metadata=list(long=long,ulp=1.0000000000000002,tiny=0.0000000000000002,quantity="12345678901234567890.123456789"))
path <- file.path(e,"long-unicode.json");Save(d,path);back <- Open(path)
stopifnot(isTRUE(all.equal(d,back,tolerance=0,check.attributes=FALSE)),back$metadata$long==long,back$metadata$ulp==1.0000000000000002,back$metadata$tiny==0.0000000000000002)
arranged <- Arrange(d,LayoutParams=LayoutParams(algorithm="elk-layered"));stopifnot(isTRUE(all.equal(arranged$metadata,d$metadata,tolerance=0)))
for(format in c("mermaid","dot","drawio")){path <- file.path(e,paste0("long-unicode.",format));Export(d,path,format=format);stopifnot(isTRUE(all.equal(Import(path),d,tolerance=0,check.attributes=FALSE)))}
cat("Long Unicode native/kernel/interchange serialization and exact binary64 preservation PASS\n")

# Compare the actual bits across the finite exponent range.
binary64 <- c(-0.0, 0.0, 1+2^-52, .Machine$double.xmin*2^-52,
              -.Machine$double.xmin*2^-52, .Machine$double.xmin,
              9007199254740992, 1e100, .Machine$double.xmax, -.Machine$double.xmax)
range_diagram <- Diagram(list(Node(1,metadata=list(values=as.list(binary64), literal="9007199254740993")),Node("1")),
                         list(Edge("e",1,"1")),id="binary64-range")
exact_range <- function(document) {
 values <- document$nodes[[1]]$metadata$values
 stopifnot(identical(writeBin(as.double(unlist(values)),raw(),8),writeBin(binary64,raw(),8)),
           identical(document$nodes[[1]]$metadata$literal,"9007199254740993"),
           is.numeric(document$edges[[1]]$source),identical(document$edges[[1]]$target,"1"))
}
range_path <- file.path(e,"binary64-range.json")
Save(range_diagram,range_path)
exact_range(Open(range_path))
exact_range(Arrange(range_diagram))
range_scope <- new.env()
eval(parse(text=Code(range_diagram,"r")),envir=range_scope)
exact_range(range_scope$diagram)
corrupt_path <- file.path(e,"unsafe-integer.json")
bad <- sub('9007199254740992.0','9007199254740993',readLines(range_path,warn=FALSE),fixed=TRUE)
stopifnot(!identical(bad,readLines(range_path,warn=FALSE)))
writeLines(bad,corrupt_path)
stopifnot(inherits(try(Open(corrupt_path),silent=TRUE),"try-error"),
          inherits(try(Node(9007199254740992),silent=TRUE),"try-error"))
Export(range_diagram,file.path(e,"precision-r.html"))
