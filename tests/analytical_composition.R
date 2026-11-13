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
