library(DiagramEngine)
d <- Diagram(list(Node("a",NodeParams=NodeParams(x=20,y=30)),Node("b",NodeParams=NodeParams(x=200,y=30)),Node("other")),
             list(Edge("ab","a","b",EdgeParams=EdgeParams(waypoints=list(c(120,-0.0))),metadata=list(ulp=1.0000000000000002)),Edge("bc","b","other")),
             title="Source")
c <- CopySection(d,c("a","b"),title="  Named control  ")
stopifnot(c$title=="Named control",d$title=="Source",length(c$edges)==1L,length(d$edges)==2L)
file <- tempfile(fileext=".diagram.json");Save(c,file);c <- Open(file)
stopifnot(1/c$edges[[1]]$EdgeParams$waypoints[[1]][[2]]==-Inf)
target <- Diagram(list(Node("existing",metadata=list(zero=-0.0,ulp=1.0000000000000002))),title="Destination",ThemeParams=ThemeParams(mode="ink"))
after <- PasteSection(target,c,300,200)
stopifnot(after$title==target$title,identical(after$ThemeParams,target$ThemeParams),
          isTRUE(all.equal(after$nodes[[1]],target$nodes[[1]],tolerance=0)),
          1/after$nodes[[1]]$metadata$zero==-Inf,after$nodes[[1]]$metadata$ulp==1.0000000000000002,
          length(after$nodes)==3L,
          after$edges[[1]]$source==after$nodes[[2]]$id,after$edges[[1]]$target==after$nodes[[3]]$id,
          after$edges[[1]]$metadata$ulp==1.0000000000000002,
          isTRUE(all.equal(after$edges[[1]]$EdgeParams$waypoints,list(list(400,170)),tolerance=0)))
cat("Named component preserved native data and destination settings\n")
