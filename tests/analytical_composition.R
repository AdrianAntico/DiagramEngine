library(DiagramEngine)
diagram <- Diagram(list(Node(1),Node("1"),Node("panel")),id="board",
                   metadata=list(zero=-0.0,ulp=1+2^-52))
value <- Composition(diagram,
 list(ComponentParams("table","panel","table","data/table.html","</script>",
                      key_column="id",filter_on_selection=TRUE)),
 list(SelectionBinding("first",1),SelectionBinding("second","1")),
 CompositionParams(initial_selection="second"))
file <- tempfile(fileext=".json")
Save(value,file)
reopened <- Open(file)
stopifnot(isTRUE(all.equal(value,reopened,tolerance=0)),
          identical(1/reopened$diagram$metadata$zero,-Inf),
          identical(reopened$bindings[[2]]$node,"1"),
          reopened$components[[1]]$owner=="TableEngine",
          "filter_on_selection" %in% names(Discover("ComponentParams")[[1]]))
html <- as.character(Render(reopened,assets=FALSE,mode="reader"))
stopifnot(grepl(paste0(intToUtf8(92),"u003c/script>"),html,fixed=TRUE),
          !grepl("data-diagramengine-assets",html,fixed=TRUE))
changed <- UpdateComponent(value,"table",title="Revised",height=260L)
stopifnot(identical(changed$bindings,value$bindings),
          identical(changed$diagram,value$diagram),
          value$components[[1]]$title=="</script>",
          changed$components[[1]]$height==260L)
for (source in c("../table.html","https://example.net/table.html","table.html?q=1","table.html\n")) {
 stopifnot(tryCatch({UpdateComponent(value,"table",source=source);FALSE},
                   error=function(error) grepl("relative",conditionMessage(error))))
}
cat("R composition round trip, typed bindings, retained update, and artifact refusals passed\n")

sides <- c("left","right")
pair <- Node(1, ports=Port(id=sides,side=sides,offset=.3))
stopifnot(identical(pair, Node(1,ports=list(Port("left","left",.3),Port("right","right",.3)))))
stopifnot(inherits(try(Node(1,ports=Port(id=sides,side=list("left"))),silent=TRUE),"try-error"))
diagram <- Diagram(list(pair,Node("1"),Node("panel")),id="board")
components <- list(ComponentParams("table","panel","table","data/table.html","Details"))
linked <- Composition(diagram,components,SelectionBinding(key=c("a","b"),node=list(1,"1")))
stopifnot(identical(linked,Composition(diagram,components,list(SelectionBinding("a",1),SelectionBinding("b","1")))))
path <- tempfile(fileext=".json")
Save(linked,path)
stopifnot(isTRUE(all.equal(Open(path),linked,tolerance=0)),
          inherits(try(SelectionBinding(c("a","b"),1),silent=TRUE),"try-error"))
