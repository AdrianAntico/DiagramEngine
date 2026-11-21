.de_prepared_source_import <- function(path, options, module, subject, extra) {
  if (!is.character(path) || length(path) != 1L || is.na(path) || !nzchar(path) ||
      startsWith(path, "//") || startsWith(path, "\\\\"))
    .de_fail(paste("Choose one local", subject, "file"))

  python <- Sys.getenv("DIAGRAMENGINE_PYTHON", unset = "")
  if (!nzchar(python)) python <- Sys.which("python3")
  if (!nzchar(python)) python <- Sys.which("python")
  if (!nzchar(python)) .de_fail("Set DIAGRAMENGINE_PYTHON to an installed diagramengine environment")

  folder <- tempfile("diagramengine-prepared-source-")
  if (!dir.create(folder)) .de_fail("Could not create the prepared source import work directory")
  on.exit(unlink(folder, recursive = TRUE), add = TRUE)
  request <- file.path(folder, "request.json")
  native <- file.path(folder, "source.diagram.json")
  errors <- file.path(folder, "stderr")
  writeLines(enc2utf8(.de_json(options)), request, useBytes = TRUE)
  status <- system2(python, shQuote(c("-m", module, path, request, native)),
                    stdout = FALSE, stderr = errors, timeout = 30)
  if (!identical(status, 0L)) {
    lines <- if (file.exists(errors)) readLines(errors, warn = FALSE, encoding = "UTF-8") else character()
    surfaced <- lines[startsWith(lines, "DIAGRAMENGINE:")]
    if (length(surfaced)) stop(surfaced[[1L]], call. = FALSE)
    .de_fail(paste0(subject, " import requires installed diagramengine. Set DIAGRAMENGINE_PYTHON and use diagramengine[", extra, "] for YAML."))
  }
  Open(native)
}

ImportKubernetes <- function(path, namespaces = NULL, id = "kubernetes-manifests", title = NULL) {
  if (!is.null(namespaces) && (!is.character(namespaces) || anyNA(namespaces)))
    .de_fail("Choose literal Kubernetes namespaces")
  if (!is.null(title) && (!is.character(title) || length(title) != 1L || is.na(title)))
    .de_fail("Use one title string")
  options <- list(namespaces = if (is.null(namespaces)) NULL else as.list(namespaces), id = id, title = title)
  .de_prepared_source_import(path, options, "diagramengine._kubernetes_source_bridge", "Kubernetes manifest", "kubernetes")
}

ImportGitHubWorkflow <- function(path, jobs = NULL, id = NULL, title = NULL) {
  if (!is.null(jobs) && (!is.character(jobs) || anyNA(jobs)))
    .de_fail("Choose literal GitHub Actions job identities")
  if (!is.null(title) && (!is.character(title) || length(title) != 1L || is.na(title)))
    .de_fail("Use one title string")
  options <- list(jobs = if (is.null(jobs)) NULL else as.list(jobs), id = id, title = title)
  .de_prepared_source_import(path, options, "diagramengine._github_actions_source_bridge", "GitHub Actions workflow", "workflows")
}
