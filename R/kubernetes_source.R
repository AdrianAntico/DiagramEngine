ImportKubernetes <- function(path, namespaces = NULL, id = "kubernetes-manifests", title = NULL) {
  if (!is.character(path) || length(path) != 1L || is.na(path) || !nzchar(path) ||
      startsWith(path, "//") || startsWith(path, "\\\\"))
    .de_fail("Choose one local Kubernetes manifest file")
  if (!is.null(namespaces) && (!is.character(namespaces) || anyNA(namespaces)))
    .de_fail("Choose literal Kubernetes namespaces")
  if (!is.null(title) && (!is.character(title) || length(title) != 1L || is.na(title)))
    .de_fail("Use one title string")

  python <- Sys.getenv("DIAGRAMENGINE_PYTHON", unset = "")
  if (!nzchar(python)) python <- Sys.which("python3")
  if (!nzchar(python)) python <- Sys.which("python")
  if (!nzchar(python)) .de_fail("Set DIAGRAMENGINE_PYTHON to an installed diagramengine environment")

  folder <- tempfile("diagramengine-kubernetes-")
  if (!dir.create(folder)) .de_fail("Could not create the Kubernetes import work directory")
  on.exit(unlink(folder, recursive = TRUE), add = TRUE)
  request <- file.path(folder, "request.json")
  native <- file.path(folder, "source.diagram.json")
  errors <- file.path(folder, "stderr")
  writeLines(enc2utf8(.de_json(list(namespaces = if (is.null(namespaces)) NULL else as.list(namespaces),
                                  id = id, title = title))), request, useBytes = TRUE)
  status <- system2(python, shQuote(c("-m", "diagramengine._kubernetes_source_bridge",
                                    path, request, native)), stdout = FALSE, stderr = errors, timeout = 30)
  if (!identical(status, 0L)) {
    lines <- if (file.exists(errors)) readLines(errors, warn = FALSE, encoding = "UTF-8") else character()
    surfaced <- lines[startsWith(lines, "DIAGRAMENGINE:")]
    if (length(surfaced)) stop(surfaced[[1L]], call. = FALSE)
    .de_fail("Kubernetes import requires installed diagramengine. Set DIAGRAMENGINE_PYTHON and use diagramengine[kubernetes] for YAML.")
  }
  Open(native)
}
