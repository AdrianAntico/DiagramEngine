.de_dependency_ids <- function(values, role) {
  if (is.null(values) || (!is.list(values) && !is.atomic(values)) || is.object(values) ||
      !is.null(dim(values)) || !is.null(names(values))) {
   .de_fail(paste(role, "identities must be an unnamed list or vector"))
  }
  lapply(as.list(values), function(value) {
   .de_id(value)
   value
  })
}
AnalyzeDependencies <- function(document, edges, targets=NULL, prerequisite_end="source", node="node", timeout=60, structure=FALSE) {
 request <- list(operation="analyzeDependencies", document=Open(document),
                 edges=.de_dependency_ids(edges, "dependency edge"),
                 targets=if (is.null(targets)) NULL else .de_dependency_ids(targets, "target node"),
                 prerequisite_end=prerequisite_end, structure=structure)
 .de_kernel(request, node, timeout)
}

DependencyView <- function(document, edges, targets, id, title=NULL,
                           direction="prerequisites", prerequisite_end="source", node="node", timeout=60) {
 .de_id(id)
 result <- .de_kernel(list(operation="dependencyView",document=Open(document),
                          edges=.de_dependency_ids(edges,"dependency edge"),
                          targets=.de_dependency_ids(targets,"target node"),
                          id=id,title=title,direction=direction,prerequisite_end=prerequisite_end),node,timeout)
 result$document <- Open(result$document)
 result
}
