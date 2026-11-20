library(DiagramEngine)

args <- commandArgs(trailingOnly = TRUE)
if (length(args) == 0L) {
  document <- Template("parallel-review")
  trace <- TraceBpmn(document, task_times = list(BpmnTaskTime("budget", 2000L), BpmnTaskTime("assess", 3000L)))
  phases <- vapply(trace$trace, function(event) event$phase, "")
  stopifnot(trace$status == "completed", trace$elapsed_ms == 3000L,
            all(c("parallel_split", "parallel_wait", "parallel_join") %in% phases))
  with_path <- TraceBpmn(document, task_times = list(BpmnTaskTime("budget", 2000L), BpmnTaskTime("assess", 3000L)),
                         include_path = TRUE)
  stopifnot(length(with_path$flow_traversals) == length(document$edges),
            all(vapply(with_path$flow_traversals, function(record) record$count == 1L, logical(1L))))
  with_path$flow_traversals <- NULL
  stopifnot(identical(with_path, trace))
  native <- tempfile(fileext = ".diagram.json")
} else {
  stopifnot(length(args) == 2L)
  document <- Open(args[[1]])
  timings <- list(BpmnTaskTime("preflight", 2000L), BpmnTaskTime("observe", 6500L),
                  BpmnTaskTime("audit", 1000L), BpmnTaskTime("apply", 1500L),
                  BpmnTaskTime("hold", 1000L))
  flows <- c("apply-route", "hold-route")
  traces <- lapply(flows, function(flow) {
    TraceBpmn(document, decisions = list(BpmnDecision("decision", flow)), task_times = timings)
  })
  names(traces) <- flows
  stopifnot(traces[[1]]$status == "completed", traces[[1]]$elapsed_ms == 10000L,
            traces[[2]]$status == "completed", traces[[2]]$elapsed_ms == 9500L,
            TraceBpmn(document, task_times = timings)$status == "decision_required")
  for (kind in c("bpmn-gateway", "bpmn-inclusive-gateway")) {
    merged <- Update(document, "split", NodeContentParams = NodeContentParams(kind = kind))
    merged <- Update(merged, "join", NodeContentParams = NodeContentParams(kind = kind))
    choices <- list(BpmnDecision("split", "split-observe"), BpmnDecision("decision", "apply-route"))
    stopifnot(TraceBpmn(merged, decisions = choices)$status == "completed")
    guarded <- Update(merged, "join-decision", kind = "edge",
                      BpmnParams = BpmnParams(condition = "change_window_approved"))
    refusal <- tryCatch(TraceBpmn(guarded, decisions = choices), error = conditionMessage)
    stopifnot(ValidateBpmn(guarded)$valid,
              is.character(refusal),
              grepl("unconditional merge exit or an explicit downstream decision at join", refusal, fixed = TRUE))
  }
  native <- file.path(args[[2]], "cutover-r.diagram.json")
  jsonlite::write_json(traces, file.path(args[[2]], "scenarios-r.json"),
                       auto_unbox = TRUE, null = "null", digits = NA)
}
Save(document, native)
stopifnot(identical(Open(native), document))
scope <- new.env()
eval(parse(text = Code(document, "r")), envir = scope)
stopifnot(isTRUE(all.equal(scope$diagram, document, tolerance = 0)))
cat("BPMN scenario replay, native reopen and R code reconstruction passed.\n")
