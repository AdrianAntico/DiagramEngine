\name{Worker}
\alias{PublishSource}
\alias{RenderPreview}
\alias{ComparePreviews}
\alias{ExploreLayouts}
\alias{InspectPreview}
\alias{ExportReviewedDiagram}
\alias{ImportPythonSource}
\alias{ImportJavaScriptSource}
\alias{ImportPythonProject}
\alias{ImportRPackageSource}
\alias{ImportPDFNavigation}
\alias{ImportOpenAPI}
\alias{ImportSQLiteSchema}
\alias{ImportCompose}
\alias{ImportNpmLock}
\alias{ImportGoModule}
\alias{ReconstructRaster}
\title{Import local sources and inspect rendered previews}
\description{Run the corresponding installed Python operation on local files. Set \code{DIAGRAMENGINE_PYTHON} to the interpreter with DiagramEngine and the required extras. Preview operations need the preview extra and a Playwright browser.}
\usage{
PublishSource(source, output, PublicationParams = NULL,
    SourceDeliveryParams = NULL, source_kind = "auto", selection = NULL,
    previous = NULL, reviewed = NULL, decisions = NULL,
    powerpoint = FALSE, vector = FALSE, code = FALSE,
    evidence = FALSE, channel = NULL, node = "node",
    timeout = 120)
RenderPreview(document, output, width = 1440,
    height = 900, minimum_label_size = 12, channel = NULL,
    pdf = FALSE, timeout = 30)
ComparePreviews(candidates, output, width = 1440,
    height = 900, minimum_label_size = 12, channel = NULL,
    timeout = 30, reference = NULL)
ExploreLayouts(document, output, width = 1440,
    height = 900, minimum_label_size = 12, reflow = FALSE,
    polish = FALSE, channel = NULL, node = "node",
    timeout = 30)
InspectPreview(review, candidate = NULL, reference = FALSE,
    region = NULL)
ExportReviewedDiagram(document, review, output,
    expected_png_sha256, candidate = NULL, formats = c("html","pptx","r","python"))
ImportPythonSource(source_root, files = NULL, id = "python-source-imports",
    title = "Python module imports")
ImportJavaScriptSource(source_root, files = NULL, resolution = "explicit",
    id = "javascript-source-imports", title = "JavaScript and TypeScript declarations")
ImportPythonProject(path, view = "all", id = NULL,
    title = NULL)
ImportRPackageSource(source_root, files = NULL, fields = NULL,
    include_uninspected = TRUE, id = "r-package-declarations", title = "R package dependencies")
ImportPDFNavigation(path, mode = "outline", pages = NULL,
    id = "pdf-navigation", title = NULL)
ImportOpenAPI(path, operations, id = "openapi-contract",
    title = NULL, include_inline = FALSE, include_parameters = FALSE)
ImportSQLiteSchema(path, tables = NULL, id = "sqlite-schema",
    title = NULL)
ImportCompose(path, services = NULL, id = "compose-services",
    title = NULL)
ImportNpmLock(path, package_paths = NULL, id = "npm-lock-dependencies",
    title = NULL, include_optional = TRUE, include_dev = FALSE)
ImportGoModule(path, members = NULL, include_indirect = TRUE,
    id = "go-module-dependencies", title = NULL)
ReconstructRaster(path, mode = "faithful", node = "node",
    normalize_lighting = FALSE)
}
\arguments{
\item{path, source, source_root}{Input file or source directory.}
\item{output}{Output directory.}
\item{candidates, document}{Native diagram or named list of diagrams.}
\item{id, title}{Diagram identity and title.}
\item{PublicationParams, SourceDeliveryParams}{Typed settings constructed with the named constructor.}
\item{height, minimum_label_size, width}{Viewport dimensions and minimum text size in pixels.}
\item{channel}{Installed browser channel, or NULL for bundled Chromium.}
\item{node, timeout}{Node executable and time limit in seconds.}
\item{fields, files, members, operations, package_paths, pages, selection, services, tables}{Vector of selected inputs.}
\item{formats}{Requested delivery formats.}
\item{region}{Crop rectangle in pixels.}
\item{candidate, expected_png_sha256, reference, review}{Review directory, candidate name, reference selection or required PNG digest.}
\item{decisions, previous, reviewed}{Prior publication, reviewed copy and explicit conflict resolutions.}
\item{mode, resolution, source_kind, view}{Source interpretation or view. See the operation signature for its default.}
\item{code, evidence, include_dev, include_indirect, include_inline, include_optional, include_parameters, include_uninspected, normalize_lighting, pdf, polish, powerpoint, reflow, vector}{Logical controls for the requested operation.}
}
\value{Imports return a native diagram. Reconstruction includes the native document in its report. Other operations return the worker report. InspectPreview includes raw PNG bytes.}
