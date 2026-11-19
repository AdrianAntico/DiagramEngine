PublicationParams <- function(width = 1440L, height = 900L, minimum_label = 16L, max_pages = 160L) {
  structure(list(width = width, height = height, minimum_label = minimum_label,
                 max_pages = max_pages), class = "diagramengine_publication_params")
}

.de_publication_frame <- function(settings) {
  if (!inherits(settings, "diagramengine_publication_params"))
    .de_fail("Use the named PublicationParams constructor")
  unclass(settings)
}

ComposePublication <- function(document, PublicationParams = DiagramEngine::PublicationParams(),
                               node = "node", timeout = 120) {
  Open(.de_kernel(list(operation = "composePublication", document = Open(document),
                       frame = .de_publication_frame(PublicationParams)), node, timeout))
}

RefreshPublication <- function(previous, incoming, reviewed = NULL, PublicationParams = NULL,
                               node = "node", timeout = 120) {
  frame <- if (is.null(PublicationParams)) NULL else .de_publication_frame(PublicationParams)
  info <- .de_kernel(list(operation = "refreshPublication", previous = Open(previous), incoming = Open(incoming),
                          reviewed = if (is.null(reviewed)) NULL else Open(reviewed), frame = frame), node, timeout)
  if (info$status == "ready") info$publication <- Open(info$publication)
  info
}
