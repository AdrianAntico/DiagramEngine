args <- commandArgs(trailingOnly=TRUE)
stopifnot(length(args) %in% 1:2,
          length(args)==1L || args[[2]] %in% c("--reopen","--filter"))
reopen <- "--reopen" %in% args
filter <- "--filter" %in% args
target <- args[[1]]
dir.create(target, recursive=TRUE, showWarnings=FALSE)
stages <- c("ingest", "validate", "publish")
archives <- file.path(target, c("diagram.json", "plot.rds", "table.json", "notes.json"))
if (reopen) {
 diagram <- DiagramEngine::Open(archives[[1]])
 plot <- PlotEngine::Open(archives[[2]])
 table <- TableEngine::Open(archives[[3]])
 notes <- TextEngine::Open(archives[[4]])
} else {
 if (any(file.exists(archives))) stop("Use --reopen or a new output directory.")
 data <- data.table::data.table(stage=stages, records=c(120L,104L,96L),
                               score=c(1+2^-52,-0.0,0.8125))
 nodes <- lapply(seq_along(stages), function(i) DiagramEngine::Node(
  stages[[i]], c("Ingest","Validate","Publish")[[i]],
  NodeParams = DiagramEngine::NodeParams(x=62+(i-1)*315,y=26,width=188,height=58)))
 panels <- list(
  DiagramEngine::Node("plot-panel","",NodeParams = DiagramEngine::NodeParams(x=16,y=124,width=445,height=315)),
  DiagramEngine::Node("table-panel","",NodeParams = DiagramEngine::NodeParams(x=479,y=124,width=445,height=315)),
  DiagramEngine::Node("notes-panel","",NodeParams = DiagramEngine::NodeParams(x=16,y=457,width=908,height=145))
 )
 diagram <- DiagramEngine::Diagram(c(nodes,panels), list(
  DiagramEngine::Edge("to-validate","ingest","validate"),
  DiagramEngine::Edge("to-publish","validate","publish")),
  id="stage-board",title="Record pipeline",
  EditorParams=DiagramEngine::EditorParams(toolbar=FALSE,inspector=FALSE,minimap=FALSE,palette=FALSE,height=745))
 plot <- PlotEngine::Bars(
  data=data,x="stage",y="records",height=246,theme="studio",
  TitleParams=PlotEngine::TitleParams(text="Records by stage"),
  ToolboxParams=PlotEngine::ToolboxParams(show=FALSE),
  GridParams=PlotEngine::GridParams(top=85,bottom=52))
 table <- TableEngine::Table(data,theme="studio",density="compact",
  InteractionParams=TableEngine::InteractionParams(
   sorting=TRUE,filtering=TRUE,search=FALSE,pagination=FALSE,selection="single",editable=FALSE))
 notes <- TextEngine::Text(TextEngine::Paragraph(paste(
  "Select a stage to locate it in the diagram, chart, and table.",
  "The values are supplied examples. The record counts and scores describe distinct fields.")),
  title="Reading the board")
 DiagramEngine::Save(diagram,archives[[1]])
 PlotEngine::Save(plot,archives[[2]])
 TableEngine::Save(table,archives[[3]])
 TextEngine::Save(notes,archives[[4]])
}
if (!file.exists(file.path(target,"plot.html"))) PlotEngine::Export(plot,file.path(target,"plot.html"))
if (!file.exists(file.path(target,"table.html"))) TableEngine::Export(table,file.path(target,"table.html"))
if (!file.exists(file.path(target,"notes.html"))) TextEngine::Export(notes,file.path(target,"notes.html"))
path <- file.path(target,"composition.json")
if (reopen) {
 composition <- DiagramEngine::Open(path)
} else {
 composition <- DiagramEngine::Composition(diagram,list(
 DiagramEngine::ComponentParams(id = "plot",node = "plot-panel",kind = "plot",source = "plot.html",title = "Records by stage",height=315),
 DiagramEngine::ComponentParams(id = "table",node = "table-panel",kind = "table",source = "table.html",title = "Supplied observations",
                                height=315,key_column="stage",filter_on_selection=filter),
 DiagramEngine::ComponentParams(id = "notes",node = "notes-panel",kind = "text",source = "notes.html",title = "Reading the board",height=185)),
 lapply(stages,function(stage) DiagramEngine::SelectionBinding(stage,stage)),
 DiagramEngine::CompositionParams(min_width=945))
 DiagramEngine::Save(composition,path)
}
DiagramEngine::Export(composition,file.path(target,"index.html"),mode="reader")
