AnalyzeDependencies <- function(document, edges, targets=NULL, prerequisite_end="source", node="node", timeout=60, structure=FALSE) {
 identities <- function(values, role) {
  if (is.null(values) || (!is.list(values) && !is.atomic(values)) || is.object(values) ||
      !is.null(dim(values)) || !is.null(names(values))) {
   .de_fail(paste(role, "identities must be an unnamed list or vector"))
  }
  lapply(as.list(values), function(value) {
   .de_id(value)
   value
  })
 }
 request <- list(operation="analyzeDependencies", document=Open(document),
                 edges=identities(edges, "dependency edge"),
                 targets=if (is.null(targets)) NULL else identities(targets, "target node"),
                 prerequisite_end=prerequisite_end, structure=structure)
 .de_kernel(request, node, timeout)
}
