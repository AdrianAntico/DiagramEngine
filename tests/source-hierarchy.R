library(DiagramEngine)

source <- Diagram(list(
  Node("inputs", "Inputs", NodeParams(shape="group", width=390, height=230)),
  Node("outputs", "Outputs", NodeParams(shape="group", width=390, height=230)),
  Node(1L, "Measure", NodeParams(parent="inputs"), metadata=list(value=-0.0)),
  Node("1", "Stage", NodeParams(parent="inputs")),
  Node("check", "Validate", NodeParams(parent="outputs")),
  Node("final", "Publish", NodeParams(parent="outputs"))
), list(Edge("first",1L,"1"),Edge("interface","1","check"),Edge("done","check","final")),
id="typed-source",title="Survey review")

index <- SourceIndex(source)
plan <- DecomposeSource(source, SourceDecompositionParams("authored", 3L))
stopifnot(identical(index$sourceFingerprint,plan$sourceFingerprint),
          length(index$entities)==6L,length(index$relationships)==3L)
first <- Filter(function(edge) identical(edge$id,"first"),index$relationships)[[1L]]
stopifnot(is.numeric(first$source),identical(first$target,"1"))
scope <- SourceWorkspace(source,plan)
stopifnot(identical(scope$component,plan$root$id),length(scope$document$edges)==3L)
child <- plan$root$children[[1L]]
while(length(child$children)) child <- child$children[[1L]]
local <- SourceWorkspace(source,plan,child$id)
book <- ComposeSourcePublication(source,plan,workspaces=list(local))
path <- tempfile(fileext=".diagram.json")
Save(book,path)
exact <- tail(Open(path)$pages,1L)[[1L]]
stopifnot(length(CompareRevisions(source,exact))==0L,1/Inspect(exact,1L)$metadata$value==-Inf)
operations <- c("SourceIndex","SourceDecompositionParams","DecomposeSource","SourceWorkspace","ComposeSourcePublication")
stopifnot(all(operations %in% names(Discover())))
unlink(path)
cat("R source index, workspace, composition, typed identities and signed-zero save/reopen passed\n")

delivery <- c("SourceDeliveryParams", "SelectSourcePublication")
stopifnot(all(delivery %in% names(Discover())),
          identical(names(formals(SourceDeliveryParams)),
                    c("max_candidates", "refinement_passes", "max_review_pages", "redesign_trials", "objective")),
          identical(SourceDeliveryParams(objective = "trace")$objective, "trace"))
if (identical(Sys.getenv("DIAGRAMENGINE_TEST_SOURCE_DELIVERY"), "1")) {
  selected <- SelectSourcePublication(source,
    PublicationParams(editorial = PublicationEditorialParams(context = "Preserve exact source",
                                                             heading_style = NodeStyleParams(font_size = 24))),
    SourceDeliveryParams(1L, 0L, 20L, 0L, objective = "trace"))
  original <- tail(selected$publication$pages, 1L)[[1L]]
  stopifnot(identical(selected$review$format, "DiagramEngineSourceDeliveryReview"),
            identical(selected$review$objective, "trace"),
            length(CompareRevisions(source, original)) == 0L,
            1 / Inspect(original, 1L)$metadata$value == -Inf)
  cat("R quality-reviewed source delivery, typed editorial and exact original passed\n")
}
