library(DiagramEngine)
nodes <- lapply(1:12,function(i) {
  Node(paste0("node",i),paste0("λ </script> ",i),
       NodeParams=NodeParams(x=10*i,y=0),
       metadata=if(i %% 2L) list(exact=1.0000000000000002,zero=-0.0)
                else list(zero=0.0,exact=1.0000000000000002))
})
edges <- lapply(1:11,function(i) Edge(paste0("edge",i),nodes[[i]]$id,nodes[[i+1L]]$id))
d <- Diagram(nodes=nodes,edges=edges)
check <- function(doc) {
  file <- tempfile()
  on.exit(unlink(file))
  Save(doc,file)
  expected <- paste(readLines(file,encoding="UTF-8"),collapse="\n")
  expected <- gsub("<",paste0(intToUtf8(92),"u003c"),expected,fixed=TRUE)
  marker <- paste0('data-de-value>',expected,'</script>')
  for(mode in c("author","reader")) {
    html <- as.character(Render(doc,assets=FALSE,mode=mode))
    stopifnot(grepl(marker,html,fixed=TRUE))
  }
}
check(d)
changed <- d
changed$nodes[[6L]]$label <- "Edited"
changed$nodes[[5L]]$metadata$zero <- 0.0
check(changed)
check(d)
invalid <- d
invalid$edges[[1L]]$target <- "missing"
stopifnot(inherits(try(Render(invalid,assets=FALSE),silent=TRUE),"try-error"))
cat("Native render payload, cache invalidation and precision verified\n")
