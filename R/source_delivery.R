SourceDeliveryParams <- function(max_candidates = 4L, refinement_passes = 1L, max_review_pages = 200L,
                                 redesign_trials = 4L, objective = "balanced") {
  if (!is.character(objective) || length(objective) != 1L || !(objective %in% c("balanced", "briefing", "trace", "flow")))
    .de_fail("Source delivery objective must be balanced, briefing, trace or flow")
  structure(list(max_candidates = max_candidates, refinement_passes = refinement_passes,
                 max_review_pages = max_review_pages, redesign_trials = redesign_trials, objective = objective),
            class = "diagramengine_source_delivery_params")
}

SelectSourcePublication <- function(document, PublicationParams = NULL, SourceDeliveryParams = NULL,
                                    previous = NULL, channel = NULL, evidence = NULL,
                                    node = "node", timeout = 120, reviewed = NULL, decisions = NULL) {
  if (!is.null(reviewed) && is.null(previous))
    .de_fail("A reviewed source diagram requires a previous publication")
  if (!is.null(decisions) && is.null(previous))
    .de_fail("Reconciliation decisions require a previous publication")
  settings <- SourceDeliveryParams
  if (is.null(settings)) settings <- DiagramEngine::SourceDeliveryParams()
  if (!inherits(settings, "diagramengine_source_delivery_params") ||
      !.de_fields(unclass(settings), names(formals(DiagramEngine::SourceDeliveryParams))))
    .de_fail("Use the named SourceDeliveryParams constructor")
  if (!is.numeric(timeout) || length(timeout) != 1L || !is.finite(timeout) || timeout <= 0 || timeout > 120)
    .de_fail("Source delivery timeout must be positive and at most 120 seconds")
  frame <- if (is.null(PublicationParams)) NULL else .de_publication_frame(PublicationParams)

  python <- Sys.getenv("DIAGRAMENGINE_PYTHON", unset = "")
  if (!nzchar(python)) python <- Sys.which("python3")
  if (!nzchar(python)) python <- Sys.which("python")
  if (!nzchar(python))
    .de_fail("Source delivery needs diagramengine[preview] in a Python environment. Set DIAGRAMENGINE_PYTHON.")

  folder <- tempfile("diagramengine-delivery-")
  if (!dir.create(folder)) .de_fail("Could not create the source delivery work directory")
  on.exit(unlink(folder, recursive = TRUE), add = TRUE)
  source <- file.path(folder, "source.diagram.json")
  prior <- if (is.null(previous)) NULL else file.path(folder, "previous.diagram.json")
  amended <- if (is.null(reviewed)) NULL else file.path(folder, "reviewed.diagram.json")
  request <- file.path(folder, "request.json")
  publication <- file.path(folder, "publication.diagram.json")
  review <- file.path(folder, "review.json")
  output <- file.path(folder, "stdout")
  errors <- file.path(folder, "stderr")
  Save(document, source)
  if (!is.null(prior)) Save(previous, prior)
  if (!is.null(amended)) Save(reviewed, amended)
  writeLines(enc2utf8(.de_json(list(frame = frame, options = unclass(settings), previous = prior,
                                  reviewed = amended, decisions = decisions, channel = channel,
                                  evidence = evidence, node = node, timeout = timeout))),
             request, useBytes = TRUE)
  status <- system2(python, shQuote(c("-m", "diagramengine._source_delivery_bridge",
                                      source, request, publication, review)),
                    stdout = output, stderr = errors, timeout = ceiling(timeout) + 10)
  if (!identical(status, 0L)) {
    detail <- if (file.exists(errors)) trimws(paste(readLines(errors, warn = FALSE, encoding = "UTF-8"),
                                                    collapse = " ")) else ""
    if (!nzchar(detail))
      .de_fail("Source delivery needs an installed diagramengine[preview] Python environment and a compatible headless browser")
    if (startsWith(detail, "DIAGRAMENGINE:")) stop(detail, call. = FALSE)
    .de_fail(paste("Source delivery refused:", detail))
  }
  list(publication = Open(publication), review = jsonlite::fromJSON(review, simplifyVector = FALSE))
}
