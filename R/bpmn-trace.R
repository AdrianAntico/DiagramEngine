BpmnDecision <- function(gateway, flows, occurrence = 1L) {
  if(!is.character(flows)||!is.null(names(flows)))
    .de_fail("Supply outgoing flow IDs in an unnamed character vector")
  structure(list(gateway=gateway,flows=as.list(flows),occurrence=occurrence),class="BpmnDecision")
}

BpmnTaskTime <- function(task, milliseconds) {
  structure(list(task=task,milliseconds=milliseconds),class="BpmnTaskTime")
}

TraceBpmn <- function(document, start = NULL, decisions = list(), task_times = list(),
                      max_events = 2000L, node = "node", timeout = 60, include_path = FALSE) {
  records <- function(values, cls) {
    if(!is.list(values)||!is.null(names(values))||!all(vapply(values,inherits,logical(1),cls)))
      .de_fail(paste("Supply an unnamed list of",cls,"values"))
    lapply(values,unclass)
  }
  .de_kernel(list(operation="traceBpmn",document=Open(document),start=start,
                 decisions=records(decisions,"BpmnDecision"),
                 task_times=records(task_times,"BpmnTaskTime"),
                 max_events=max_events,include_path=include_path),node,timeout)
}
