library(DiagramEngine)

args <- commandArgs(trailingOnly=TRUE)
stopifnot(length(args) == 1L)
folder <- args[[1L]]
document <- Open(file.path(folder, "release.diagram.json"))
scenarios <- jsonlite::read_json(file.path(folder, "scenario-inputs.json"))
traces <- lapply(scenarios, function(scenario) {
  choices <- lapply(scenario$decisions, function(row)
    BpmnDecision(row$gateway, unlist(row$flows, use.names=FALSE), row$occurrence))
  times <- lapply(scenario$task_times, function(row) BpmnTaskTime(row$task, row$milliseconds))
  TraceBpmn(document, decisions=choices, task_times=times)
})
expected <- jsonlite::read_json(file.path(folder, "traces.json"))
stopifnot(isTRUE(all.equal(traces, expected, tolerance=0)),
          identical(1/document$metadata$observations$reference_offset, -Inf),
          identical(document$metadata$observations$reference_limit, 1.0000000000000002))
Save(document, file.path(folder, "release-r.diagram.json"))
stopifnot(identical(Open(file.path(folder, "release-r.diagram.json")), document))
cat("All three nested scenarios matched the Python traces and retained exact native precision.\n")
