library(DiagramEngine)

args <- commandArgs(trailingOnly = TRUE)
stopifnot(length(args) == 2L)
document <- Open(args[[1]])
timings <- list(BpmnTaskTime("preflight", 2000L), BpmnTaskTime("observe", 6500L),
                BpmnTaskTime("audit", 1000L), BpmnTaskTime("apply", 1500L),
                BpmnTaskTime("hold", 1000L))
traces <- lapply(c("apply-route", "hold-route"), function(flow) {
  TraceBpmn(document, decisions = list(BpmnDecision("decision", flow)), task_times = timings)
})
names(traces) <- c("apply-route", "hold-route")
stopifnot(traces[[1]]$status == "completed", traces[[1]]$elapsed_ms == 10000L,
          traces[[2]]$status == "completed", traces[[2]]$elapsed_ms == 9500L,
          TraceBpmn(document, task_times = timings)$status == "decision_required")
native <- file.path(args[[2]], "cutover-r.diagram.json")
Save(document, native)
stopifnot(identical(Open(native), document))
scope <- new.env()
eval(parse(text = Code(document, "r")), envir = scope)
stopifnot(isTRUE(all.equal(scope$diagram, document, tolerance = 0)))
jsonlite::write_json(traces, file.path(args[[2]], "scenarios-r.json"), auto_unbox = TRUE)
cat("Both BPMN scenarios, decision refusal, native reopen and R code reconstruction passed.\n")
