CompareRevisions <- function(before, after, node = "node", timeout = 60) {
  .de_kernel(list(operation = "compareRevisions", before = Open(before), after = Open(after)), node, timeout)
}

ReconcileRevisions <- function(base, reviewed, incoming, node = "node", timeout = 60) {
  result <- .de_kernel(list(operation = "reconcileRevisions", base = Open(base),
                            reviewed = Open(reviewed), incoming = Open(incoming)), node, timeout)
  if (result$status == "ready") result$document <- Open(result$document)
  result
}
