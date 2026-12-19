args <- commandArgs(trailingOnly=TRUE)
root <- args[[1]]
value <- DiagramEngine::Open(file.path(root,"composition.json"))
plot <- file.path(root,"plot.html")
assets <- if (dir.exists(plot)) {
 files <- list.files(plot,recursive=TRUE)
 paste0("plot.html/",setdiff(files,"index.html"))
} else character()
handoff <- DiagramEngine::PreparePublication(value,root,c("plot.rds","table.json","notes.json",assets),
                                            list(table="stage-observations"))
scalar_records <- function(value) {
 if (is.null(value)) return(NULL)
 if (is.list(value)) return(lapply(value,scalar_records))
 jsonlite::unbox(value)
}
jsonlite::write_json(scalar_records(handoff),file.path(root,"handoff.json"),
                     pretty=TRUE,auto_unbox=FALSE,null="null")
DiagramEngine::ExportCompositionSlides(value,file.path(root,"analytical.pptx"),list(
 DiagramEngine::ChartSlideParams(id = "plot",categories = c("ingest","validate","publish"),
  series = list(DiagramEngine::ChartSeries("records",c(120L,104L,96L))),
  category_title="Stage",value_title="Records"),
 DiagramEngine::TableSlideParams(id = "table",columns = c("Stage","Records","Exact score"),rows = list(
  c("ingest","120","1.0000000000000002"),c("validate","104","-0.0"),c("publish","96","0.8125"))),
 DiagramEngine::TextSlideParams(id = "notes",paragraphs = c("Supplied observations","Counts and scores describe distinct fields."),
                                bold_first=TRUE)))
