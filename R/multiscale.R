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
                               node = "node", timeout = 120, decisions = NULL) {
  frame <- if (is.null(PublicationParams)) NULL else .de_publication_frame(PublicationParams)
  info <- .de_kernel(list(operation = "refreshPublication", previous = Open(previous), incoming = Open(incoming),
                          reviewed = if (is.null(reviewed)) NULL else Open(reviewed), frame = frame,
                          decisions = if (is.null(decisions)) list() else decisions), node, timeout)
  if (info$status == "ready") info$publication <- Open(info$publication)
  info
}


ExportPublicationReview <- function(previous, proposal, path) {
  source <- function(book) {
    if(!identical(book$format,"DiagramEngineDocument"))
      .de_fail("Review needs a native multi-scale publication")
    index <- book$pages[[1L]]$metadata$publicationIndex
    if(!is.list(index)||!isTRUE(index$version==1))
      .de_fail("Review needs an indexed multi-scale publication")
    index$source
  }
  before <- Open(previous)
  previous_source <- source(before)
  fields <- c("status","sourceChanges","reviewedChanges","changedPages","removedPages","conflict")
  if(!is.list(proposal)||!all(fields %in% names(proposal)))
    .de_fail("Use a result from RefreshPublication")
  report <- proposal[fields]
  if(!identical(report$status,"ready")&&!identical(report$status,"conflict")||
     !all(vapply(report[fields[2:5]],is.list,logical(1))))
    .de_fail("Invalid publication review")
  book <- if(identical(report$status,"ready"))Open(proposal$publication) else before
  if(!identical(.de_key(source(book)),.de_key(previous_source)))
    .de_fail("The review refers to a different source diagram")
  markup <- .de_render_native(book,TRUE,"reader",standalone=TRUE,review=report)
  output <- paste0('<!doctype html><html lang="en"><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>',
    htmltools::htmlEscape(book$title),' - Publication review</title><body style="margin:0">',
    markup,'</body></html>')
  writeLines(enc2utf8(output),path,useBytes=TRUE)
  invisible(path)
}
