library(DiagramEngine)

group <- function(id,name,parent=NULL) {
  Node(id,name,NodeParams(shape="group",width=360,height=300,parent=parent))
}
draft <- Diagram(list(group("alpha","Collection"), group("beta","Review"),
  Node(1L,"Read supplied value",NodeParams(parent="alpha"),metadata=list(exact=-0.0)),
  Node("1","Review supplied value",NodeParams(parent="beta")),
  Node("next","Retain verified result",NodeParams(parent="beta"))),
  list(Edge(1L,1L,"1",label="Supplied value"),Edge("1","1","next")),
  id="pipeline",title="Scientific pipeline")
book <- ComposePublication(draft)
index <- book$pages[[1L]]$metadata$publicationIndex
stopifnot(length(index$nodes)==5L,length(index$edges)==2L,
          length(CompareRevisions(book$pages[[length(book$pages)]],draft))==0L)
saved <- tempfile(fileext=".json")
Save(book,saved)
stopifnot(is.infinite(1/Inspect(Open(saved)$pages[[length(book$pages)]],1L)$metadata$exact),
          1/Inspect(Open(saved)$pages[[length(book$pages)]],1L)$metadata$exact<0)
updated <- Update(draft,"next",label="Retain validated result")
plan <- RefreshPublication(book,updated)
stopifnot(plan$status=="ready",length(plan$publication$pages[[1L]]$metadata$publicationIndex$reusedPages)>0L)
changed_review <- Update(draft,"next",label="Reviewed instruction")
overlap <- RefreshPublication(book,updated,reviewed=changed_review)
stopifnot(overlap$status=="conflict",is.null(overlap$publication))
decision <- list(list(conflict=overlap$conflict, choice="visual"))
resolved <- RefreshPublication(book,updated,reviewed=changed_review,decisions=decision)
stopifnot(resolved$status=="ready",
          Inspect(tail(resolved$publication$pages,1)[[1L]],"next")$label=="Reviewed instruction")
Save(resolved$publication,saved)
continued <- RefreshPublication(Open(saved),Update(updated,title="Following release"))
stopifnot(continued$status=="ready",
          Inspect(tail(continued$publication$pages,1)[[1L]],"next")$label=="Reviewed instruction")
local_review <- Update(draft,1L,NodeStyleParams=NodeStyleParams(fill="#C2185B"))
first_refresh <- RefreshPublication(book,updated,reviewed=local_review)
stopifnot(first_refresh$status=="ready")
Save(first_refresh$publication,saved)
prior <- Open(saved)
stopifnot(Inspect(tail(prior$pages,1)[[1L]],1L)$NodeStyleParams$fill=="#C2185B")
next_source <- Update(updated,"1",label="Review archived value")
second_refresh <- RefreshPublication(prior,next_source)
stopifnot(second_refresh$status=="ready",length(second_refresh$sourceChanges)==1L,
          identical(second_refresh$sourceChanges[[1L]]$id,"1"))
current <- tail(second_refresh$publication$pages,1)[[1L]]
stopifnot(Inspect(current,1L)$NodeStyleParams$fill=="#C2185B",
          is.null(Inspect(current,"1")$NodeStyleParams$fill),
          1/Inspect(current,1L)$metadata$exact==-Inf)
review_file <- tempfile(fileext=".html")
ExportPublicationReview(book,overlap,review_file)
stopifnot(grepl("Publication review",paste(readLines(review_file,warn=FALSE),collapse=" "),fixed=TRUE))
prior_file <- tempfile(fileext=".json")
Save(book,prior_file)
ExportPublicationReview(prior_file,overlap,review_file)
ExportPublicationReview(prior_file,resolved,review_file)
stale <- Open(prior_file)
stale$pages[[1L]]$title <- "Same diagram, different reviewed book"
refused_file <- tempfile(fileext=".html")
refusal <- tryCatch(ExportPublicationReview(stale,overlap,refused_file),error=conditionMessage)
stopifnot(grepl("does not match the previous book",refusal,fixed=TRUE),!file.exists(refused_file))
altered <- resolved
altered$publication$title <- "Altered proposal"
refusal <- tryCatch(ExportPublicationReview(prior_file,altered,refused_file),error=conditionMessage)
stopifnot(grepl("does not match the proposed result",refusal,fixed=TRUE),!file.exists(refused_file))
style <- DesignParams(theme=ThemeParams(mode="ink"),
                      section_style=NodeStyleParams(fill="#283F66",font_size=18))
styled <- Restyle(book,style)
stopifnot(styled$pages[[1L]]$ThemeParams$mode=="ink",
  length(CompareRevisions(styled$pages[[length(styled$pages)]],draft))==0L)
structure <- AnalyzeDependencies(draft,list(1L,"1"),structure=TRUE)$structure
stopifnot(length(structure$cross_subsystem)==1L,identical(structure$critical_edges,list(1L,"1")),
          isTRUE(structure$critical_review$complete))
framed <- ComposePublication(draft, PublicationParams(editorial=PublicationEditorialParams(
  placement="rail", context="Prepared inputs and verified results",
  heading_style=NodeStyleParams(fill="#163A49", font_size=32))))
overview <- framed$pages[[1L]]
framed_nodes <- Filter(function(node) {
  role <- node$metadata$publicationRole
  !is.null(role) && startsWith(role, "editorial-")
}, overview$nodes)
stopifnot(length(framed_nodes)==2L, framed_nodes[[1L]]$label==draft$title,
          framed_nodes[[1L]]$NodeStyleParams$fill=="#163A49",
          framed_nodes[[2L]]$label=="Prepared inputs and verified results",
          length(CompareRevisions(tail(framed$pages,1)[[1L]],draft))==0L)
framed_restyle <- Restyle(framed,DesignParams(node_style=NodeStyleParams(fill="#FFFFFF"),
                                             typography=TypographyParams(body_size=13)))
stopifnot(identical(Inspect(framed_restyle$pages[[1L]],framed_nodes[[1L]]$id),framed_nodes[[1L]]))
Save(framed,saved)
framed_refresh <- RefreshPublication(Open(saved),Update(draft,title="New pipeline title"))
stopifnot(framed_refresh$status=="ready",
  Inspect(framed_refresh$publication$pages[[1L]],framed_nodes[[1L]]$id)$label=="New pipeline title",
  all(c("PublicationParams","PublicationEditorialParams","ComposePublication","RefreshPublication") %in% names(Discover())))
cat("R multi-scale composition, exact appendix, refresh, visual roles and declared analysis passed\n")

args <- commandArgs(trailingOnly=TRUE)
if(length(args)) {
  stopifnot(length(args)==2L,dir.create(args[[2L]]))
  for(case in c("enterprise","computation","operations")) {
    source <- Open(file.path(args[[1L]],case,"executive.diagram.json"))
    start <- proc.time()[[3L]]
    result <- ComposePublication(source)
    elapsed <- proc.time()[[3L]]-start
    Save(result,file.path(args[[2L]],paste0(case,".diagram.json")))
    if(case=="computation")Export(result,file.path(args[[2L]],"computation.html"),mode="reader")
    stopifnot(length(result$pages[[1L]]$metadata$publicationIndex$edges)==length(source$edges),
              length(CompareRevisions(tail(result$pages,1)[[1L]],source))==0L)
    cat(case,length(result$pages),"pages",elapsed,"seconds\n")
  }
}
