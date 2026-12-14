# Optional source and preview operations share the installed Python implementation.
.de_worker <- function(operation, arguments) {
  python <- Sys.getenv("DIAGRAMENGINE_PYTHON", unset = "")
  if (!nzchar(python)) python <- Sys.which("python")
  help <- paste("Install the matching DiagramEngine Python package with the extras for",
                operation, "and set DIAGRAMENGINE_PYTHON to that Python executable.")
  if (!file.exists(python)) .de_fail(help)
  for (field in intersect(names(arguments), c("files","fields","pages","operations","tables",
                         "services","package_paths","members","selection","region","formats"))) {
    if (!is.null(arguments[[field]])) arguments[[field]] <- as.list(arguments[[field]])
  }
  for (field in c("PublicationParams", "SourceDeliveryParams")) {
    expected <- if (field == "PublicationParams") "diagramengine_publication_params" else "diagramengine_source_delivery_params"
    if (!is.null(arguments[[field]]) && !inherits(arguments[[field]], expected))
      .de_fail(paste("Use", field, "to construct the settings"))
  }
  request <- tempfile(fileext=".json")
  response <- tempfile(fileext=".json")
  image <- tempfile(fileext=".png")
  log <- tempfile()
  diagram <- sub("[.]json$", ".diagram.json", response)
  on.exit(unlink(c(request, response, image, log, diagram)))
  writeBin(charToRaw(enc2utf8(.de_json(list(operation=operation, arguments=arguments)))), request)
  status <- system2(python, c("-I", "-m", "diagramengine._r_worker",
                              shQuote(c(request, response, image))), stdout=log, stderr=log)
  if (status != 0L || !file.exists(response)) {
    detail <- paste(readLines(log, warn=FALSE), collapse=" ")
    .de_fail(paste(operation, detail, if (grepl("module|install|import", detail, ignore.case=TRUE)) help))
  }
  if (startsWith(operation,"Import")) return(Open(response))
  value <- jsonlite::fromJSON(response, simplifyVector=FALSE)
  if (operation == "ReconstructRaster") value$document <- Open(diagram)
  if (operation == "InspectPreview") value$png <- readBin(image, "raw", n=file.size(image))
  value
}

PublishSource <- function(source, output, PublicationParams = NULL,
    SourceDeliveryParams = NULL, source_kind = "auto", selection = NULL,
    previous = NULL, reviewed = NULL, decisions = NULL,
    powerpoint = FALSE, vector = FALSE, code = FALSE,
    evidence = FALSE, channel = NULL, node = "node",
    timeout = 120) {
  .de_worker("PublishSource", list(source=source,
    output=output,
    PublicationParams=PublicationParams,
    SourceDeliveryParams=SourceDeliveryParams,
    source_kind=source_kind,
    selection=selection,
    previous=previous,
    reviewed=reviewed,
    decisions=decisions,
    powerpoint=powerpoint,
    vector=vector,
    code=code,
    evidence=evidence,
    channel=channel,
    node=node,
    timeout=timeout))
}

RenderPreview <- function(document, output, width = 1440,
    height = 900, minimum_label_size = 12, channel = NULL,
    pdf = FALSE, timeout = 30) {
  .de_worker("RenderPreview", list(document=document,
    output=output,
    width=width,
    height=height,
    minimum_label_size=minimum_label_size,
    channel=channel,
    pdf=pdf,
    timeout=timeout))
}

ComparePreviews <- function(candidates, output, width = 1440,
    height = 900, minimum_label_size = 12, channel = NULL,
    timeout = 30, reference = NULL) {
  .de_worker("ComparePreviews", list(candidates=candidates,
    output=output,
    width=width,
    height=height,
    minimum_label_size=minimum_label_size,
    channel=channel,
    timeout=timeout,
    reference=reference))
}

ExploreLayouts <- function(document, output, width = 1440,
    height = 900, minimum_label_size = 12, reflow = FALSE,
    polish = FALSE, channel = NULL, node = "node",
    timeout = 30) {
  .de_worker("ExploreLayouts", list(document=document,
    output=output,
    width=width,
    height=height,
    minimum_label_size=minimum_label_size,
    reflow=reflow,
    polish=polish,
    channel=channel,
    node=node,
    timeout=timeout))
}

InspectPreview <- function(review, candidate = NULL, reference = FALSE,
    region = NULL) {
  .de_worker("InspectPreview", list(review=review,
    candidate=candidate,
    reference=reference,
    region=region))
}

ExportReviewedDiagram <- function(document, review, output,
    expected_png_sha256, candidate = NULL, formats = c("html","pptx","r","python")) {
  .de_worker("ExportReviewedDiagram", list(document=document,
    review=review,
    output=output,
    expected_png_sha256=expected_png_sha256,
    candidate=candidate,
    formats=formats))
}

ImportPythonSource <- function(source_root, files = NULL, id = "python-source-imports",
    title = "Python module imports") {
  .de_worker("ImportPythonSource", list(source_root=source_root,
    files=files,
    id=id,
    title=title))
}

ImportJavaScriptSource <- function(source_root, files = NULL, resolution = "explicit",
    id = "javascript-source-imports", title = "JavaScript and TypeScript declarations") {
  .de_worker("ImportJavaScriptSource", list(source_root=source_root,
    files=files,
    resolution=resolution,
    id=id,
    title=title))
}

ImportPythonProject <- function(path, view = "all", id = NULL,
    title = NULL) {
  .de_worker("ImportPythonProject", list(path=path,
    view=view,
    id=id,
    title=title))
}

ImportRPackageSource <- function(source_root, files = NULL, fields = NULL,
    include_uninspected = TRUE, id = "r-package-declarations", title = "R package dependencies") {
  .de_worker("ImportRPackageSource", list(source_root=source_root,
    files=files,
    fields=fields,
    include_uninspected=include_uninspected,
    id=id,
    title=title))
}

ImportPDFNavigation <- function(path, mode = "outline", pages = NULL,
    id = "pdf-navigation", title = NULL) {
  .de_worker("ImportPDFNavigation", list(path=path,
    mode=mode,
    pages=pages,
    id=id,
    title=title))
}

ImportOpenAPI <- function(path, operations, id = "openapi-contract",
    title = NULL, include_inline = FALSE, include_parameters = FALSE) {
  .de_worker("ImportOpenAPI", list(path=path,
    operations=operations,
    id=id,
    title=title,
    include_inline=include_inline,
    include_parameters=include_parameters))
}

ImportSQLiteSchema <- function(path, tables = NULL, id = "sqlite-schema",
    title = NULL) {
  .de_worker("ImportSQLiteSchema", list(path=path,
    tables=tables,
    id=id,
    title=title))
}

ImportCompose <- function(path, services = NULL, id = "compose-services",
    title = NULL) {
  .de_worker("ImportCompose", list(path=path,
    services=services,
    id=id,
    title=title))
}

ImportNpmLock <- function(path, package_paths = NULL, id = "npm-lock-dependencies",
    title = NULL, include_optional = TRUE, include_dev = FALSE) {
  .de_worker("ImportNpmLock", list(path=path,
    package_paths=package_paths,
    id=id,
    title=title,
    include_optional=include_optional,
    include_dev=include_dev))
}

ImportGoModule <- function(path, members = NULL, include_indirect = TRUE,
    id = "go-module-dependencies", title = NULL) {
  .de_worker("ImportGoModule", list(path=path,
    members=members,
    include_indirect=include_indirect,
    id=id,
    title=title))
}

ReconstructRaster <- function(path, mode = "faithful", node = "node",
    normalize_lighting = FALSE) {
  .de_worker("ReconstructRaster", list(path=path,
    mode=mode,
    node=node,
    normalize_lighting=normalize_lighting))
}
