# Slide contract slides/1.1 for AddToSlide. R validates arguments, saves the native
# document, and runs the installed Python implementation. The manifest records
# executor "python". Qualified Export(format="pptx") stays on the Python writer
# and contract slides/1.
.de_slides_python <- function() {
 py <- Sys.getenv("DIAGRAMENGINE_PYTHON", unset="")
 if(!nzchar(py)) py <- Sys.which("python3")
 if(!nzchar(py)) py <- Sys.which("python")
 if(!nzchar(py)) stop("SLIDES_UNAVAILABLE: install diagramengine[slides] and set DIAGRAMENGINE_PYTHON", call.=FALSE)
 py
}
.de_slides_json <- function(value) jsonlite::toJSON(value, auto_unbox=TRUE, null="null", digits=NA)
.de_slides_run <- function(args) {
 py <- .de_slides_python()
 out <- tempfile(); err <- tempfile(); on.exit(unlink(c(out, err)), add=TRUE)
 status <- system2(py, shQuote(args), stdout=out, stderr=err)
 message <- paste(readLines(err, warn=FALSE), collapse="\n")
 if(!identical(status, 0L)) stop(if(nzchar(message)) message else "SLIDES_UNAVAILABLE: install diagramengine[slides]", call.=FALSE)
 jsonlite::fromJSON(paste(readLines(out, warn=FALSE), collapse="\n"), simplifyVector=FALSE)
}
.de_slides_options <- function(options) {
 .de_slides_json(list(fallback=options$fallback, picture=options$picture, title=options$title, caption=options$caption, alt_text=options$alt_text, values=options$values, sidecar=options$sidecar))
}
.de_slides_export <- function(document, path, frame, options) {
 component <- tempfile(fileext=".json"); on.exit(unlink(component), add=TRUE); Save(document, component)
 args <- c("-m", "diagramengine.slides", "export", "--component", component, "--target", path)
 if(!is.null(frame)) args <- c(args, "--frame", .de_slides_json(list(left=frame$left, top=frame$top, width=frame$width, height=frame$height)))
 if(!is.null(options)) args <- c(args, "--options", .de_slides_options(options))
 .de_slides_run(args)
}
AddToSlide <- function(component, slide, PptxFrameParams, SlideExportParams=DiagramEngine::SlideExportParams()) {
 if(!inherits(slide, "SlideTargetParams")) stop("SLIDES_TARGET: R slide must be a SlideTargetParams", call.=FALSE)
 if(!inherits(PptxFrameParams, "PptxFrameParams")) stop("SLIDES_FRAME: use PptxFrameParams(left, top, width, height)", call.=FALSE)
 if(!inherits(SlideExportParams, "SlideExportParams")) stop("SLIDES_UNSUPPORTED: use SlideExportParams(...)", call.=FALSE)
 d <- Open(component)
 component <- tempfile(fileext=".json"); on.exit(unlink(component), add=TRUE); Save(d, component)
 .de_slides_run(c("-m", "diagramengine.slides", "add", "--component", component, "--target", slide$path, "--index", format(slide$index, scientific=FALSE, trim=TRUE), "--frame", .de_slides_json(list(left=PptxFrameParams$left, top=PptxFrameParams$top, width=PptxFrameParams$width, height=PptxFrameParams$height)), "--options", .de_slides_options(SlideExportParams)))
}
