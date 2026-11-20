CompareRevisions <- function(before, after, node = "node", timeout = 60) {
  .de_kernel(list(operation = "compareRevisions", before = Open(before), after = Open(after)), node, timeout)
}

ReconcileRevisions <- function(base, reviewed, incoming, node = "node", timeout = 60, decisions = NULL) {
  if (is.null(decisions)) decisions <- list()
  if (!is.list(decisions) || !is.null(names(decisions))) .de_fail("decisions must be an unnamed list")
  result <- .de_kernel(list(operation = "reconcileRevisions", base = Open(base),
                            reviewed = Open(reviewed), incoming = Open(incoming),
                            decisions = decisions), node, timeout)
  if (result$status == "ready") result$document <- Open(result$document)
  result
}
