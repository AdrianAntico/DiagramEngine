library(DiagramEngine)
nodes <- list(Node(1, "Input", NodeParams=NodeParams(x=20,y=150)),
              Node("1", "Output", NodeParams=NodeParams(x=500,y=150)))
d <- Diagram(nodes,list(Edge("route",1,"1","Supplied link",
                 EdgeParams=EdgeParams(waypoints=list(c(-0.0,1.0000000000000002),c(310,70))))))
path <- tempfile(fileext=".json")
Save(d,path)
restored <- Open(path)
for(mode in c("concise","complete")){
 env <- new.env()
 eval(parse(text=Code(restored,mode=mode)),env)
 point <- Open(env$diagram)$edges[[1]]$EdgeParams$waypoints[[1]]
 stopifnot(1/point[[1]] == -Inf, identical(point[[2]], 1.0000000000000002))
}
next_d <- Update(d,target="route",kind="edge",EdgeParams=EdgeParams())
stopifnot(length(Open(next_d)$edges[[1]]$EdgeParams$waypoints)==0L,
          length(Open(d)$edges[[1]]$EdgeParams$waypoints)==2L)
bad <- list(NULL,list(list(TRUE,2)),list(c(1)),list(c(1,Inf)),list(c(1,1000001)),
            rep(list(c(1,2)),65),list(c(1,2,3)),list(x=1,y=2))
for(value in bad) stopifnot(inherits(try(Edge("e",1,"1",EdgeParams=EdgeParams(waypoints=value)),silent=TRUE),"try-error"))
prepared <- Diagram(data.table::data.table(id=list(1,"1")),
    data.table::data.table(id="prepared",source=1,target="1",routing="orthogonal",
                           waypoints=list(list(c(-0.0,1.0000000000000002)))))
native <- Open(prepared)$edges[[1]]
stopifnot(native$source==1,identical(native$target,"1"),native$EdgeParams$routing=="orthogonal",
          1/native$EdgeParams$waypoints[[1]][[1]]==-Inf,
          native$EdgeParams$waypoints[[1]][[2]]==1.0000000000000002)
cat("Waypoints: native persistence, code, precision, immutability and validation passed\n")
