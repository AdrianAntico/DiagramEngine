library(DiagramEngine)
out <- commandArgs(TRUE)[[1]]
read <- function(name) Open(file.path(out,paste0(name,".json")))
before <- read("crowded")
ports <- list(Port("in",direction="input",side="left",value_type="Observation"),
              Port("out",direction="output",side="right",value_type="Observation"))
after <- InsertStep(before,2,Node("audit","Record audit",ports=ports,metadata=list(zero=-0)),
                    "audit-out","in","out",make_room=TRUE)
replaced <- ReplaceShape(after,"1","diamond")
stopifnot(isTRUE(all.equal(after,read("spaced"),tolerance=0)),
          isTRUE(all.equal(replaced,read("replaced"),tolerance=0)),
          identical(1/replaced$edges[[1]]$metadata$zero,-Inf),
          "make_room" %in% names(Discover("InsertStep")$InsertStep))
scope <- new.env()
eval(parse(text=Code(replaced)),scope)
stopifnot(isTRUE(all.equal(scope$diagram,replaced,tolerance=0)))
Export(before,file.path(out,"crowded-r.html"))
Export(replaced,file.path(out,"replacement-r.pptx"))
if(file.exists(file.path(out,"branched.json"))){
 branched <- read("branched")
 spaced <- InsertStep(branched,2,Node("audit","Record audit",ports=ports,metadata=list(zero=-0.0)),
                      "audit-out","in","out",make_room=TRUE)
 stopifnot(isTRUE(all.equal(spaced,read("branched-spaced"),tolerance=0)),
           isTRUE(all.equal(spaced$nodes[[7]],branched$nodes[[7]],tolerance=0)),
           isTRUE(all.equal(spaced$edges[[5]],branched$edges[[5]],tolerance=0)),
           1/spaced$edges[[5]]$metadata$zero==-Inf)
 Export(branched,file.path(out,"branched-r.html"))
}
cat("Installed R room-making, replacement and reconstruction agree with Python\n")
