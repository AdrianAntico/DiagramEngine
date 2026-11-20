SourceDecompositionParams <- function(strategy = "adaptive", max_leaf_nodes = 24L, max_depth = 4L) {
  structure(list(strategy = strategy, max_leaf_nodes = max_leaf_nodes, max_depth = max_depth),
            class = "diagramengine_source_decomposition_params")
}

SourceIndex <- function(document, node = "node", timeout = 60) {
  .de_kernel(list(operation = "sourceIndex", document = Open(document)), node, timeout)
}

DecomposeSource <- function(document, SourceDecompositionParams = DiagramEngine::SourceDecompositionParams(),
                            node = "node", timeout = 60) {
  settings <- SourceDecompositionParams
  if (!inherits(settings, "diagramengine_source_decomposition_params") ||
      !.de_fields(unclass(settings), names(formals(DiagramEngine::SourceDecompositionParams))))
    .de_fail("Use the named SourceDecompositionParams constructor")
  .de_kernel(list(operation = "decomposeSource", document = Open(document), options = unclass(settings)),
             node, timeout)
}

SourceWorkspace <- function(document, plan, component = NULL, node = "node", timeout = 60) {
  result <- .de_kernel(list(operation = "sourceWorkspace", document = Open(document),
                           plan = plan, component = component), node, timeout)
  result$document <- Open(result$document)
  result
}

ComposeSourcePublication <- function(document, plan, PublicationParams = NULL, previous = NULL,
                                     workspaces = list(), node = "node", timeout = 120) {
  settings <- PublicationParams
  if (is.null(settings) && is.null(previous)) settings <- DiagramEngine::PublicationParams()
  frame <- if (is.null(settings)) NULL else .de_publication_frame(settings)
  Open(.de_kernel(list(operation = "composeSourcePublication", document = Open(document), plan = plan,
                       frame = frame, previous = if (is.null(previous)) NULL else Open(previous),
                       workspaces = workspaces), node, timeout))
}
