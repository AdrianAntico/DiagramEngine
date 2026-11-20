PublicationEditorialParams <- function(placement = "banner", context = NULL, heading_style = NULL,
                                       context_style = NULL) {
  structure(list(placement = placement, context = context, heading_style = heading_style,
                 context_style = context_style), class = "diagramengine_publication_editorial_params")
}

PublicationParams <- function(width = 1440L, height = 900L, minimum_label = 16L, max_pages = 160L,
                              editorial = NULL) {
  structure(list(width = width, height = height, minimum_label = minimum_label,
                 max_pages = max_pages, editorial = editorial), class = "diagramengine_publication_params")
}

.de_publication_frame <- function(settings) {
  if (!inherits(settings, "diagramengine_publication_params"))
    .de_fail("Use the named PublicationParams constructor")
  frame <- unclass(settings)
  editorial <- frame$editorial
  if (is.null(editorial)) {
    frame$editorial <- NULL
    return(frame)
  }
  if (!inherits(editorial, "diagramengine_publication_editorial_params") ||
      !.de_fields(unclass(editorial), names(formals(PublicationEditorialParams))))
    .de_fail("Use the named PublicationEditorialParams constructor")
  editorial <- unclass(editorial)
  for (field in c("heading_style", "context_style")) {
    if (!is.null(editorial[[field]])) editorial[[field]] <- .de_config(editorial[[field]], "NodeStyleParams")
  }
  frame$editorial <- editorial
  frame
}

ComposePublication <- function(document, PublicationParams = DiagramEngine::PublicationParams(),
                               node = "node", timeout = 120) {
  Open(.de_kernel(list(operation = "composePublication", document = Open(document),
                       frame = .de_publication_frame(PublicationParams)), node, timeout))
}

RefreshPublication <- function(previous, incoming, reviewed = NULL, PublicationParams = NULL,
                               node = "node", timeout = 120, decisions = NULL) {
  frame <- if (is.null(PublicationParams)) NULL else .de_publication_frame(PublicationParams)
  info <- .de_kernel(list(operation = "refreshPublication", previous = Open(previous), incoming = Open(incoming),
                          reviewed = if (is.null(reviewed)) NULL else Open(reviewed), frame = frame,
                          decisions = if (is.null(decisions)) list() else decisions), node, timeout)
  if (info$status == "ready") info$publication <- Open(info$publication)
  info
}


ExportPublicationReview <- function(previous, proposal, path) {
  before <- Open(previous)
  report <- .de_kernel(list(operation="verifyPublicationReview", previous=before, proposal=proposal))
  book <- if(identical(report$status,"ready"))Open(proposal$publication) else before
  markup <- .de_render_native(book,TRUE,"reader",standalone=TRUE,review=report)
  output <- paste0('<!doctype html><html lang="en"><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>',
    htmltools::htmlEscape(book$title),' - Publication review</title><body style="margin:0">',
    markup,'</body></html>')
  writeLines(enc2utf8(output),path,useBytes=TRUE)
  invisible(path)
}
