# The optional Python slide writer is the same one used by AddToSlide.
.de_analytical_bridge <- function(composition, path, operation, argument, input) {
 component <- tempfile(fileext=".json")
 payload <- tempfile(fileext=".json")
 on.exit(unlink(c(component,payload)), add=TRUE)
 Save(composition,component)
 writeLines(enc2utf8(.de_json(input)),payload,useBytes=TRUE)
 .de_slides_run(c("-m","diagramengine.slides",operation,"--component",component,
                  "--target",path,argument,payload))
}

PreparePublication <- function(composition, directory, files=character(), evidence=NULL) {
 if (!is.character(files) || anyNA(files)) .de_fail("files must be relative file names")
 if (!is.null(evidence) && (!is.list(evidence) || is.null(names(evidence))))
  .de_fail("Evidence references must be keyed by component ID")
 if (!is.null(evidence)) evidence <- lapply(evidence, as.list)
 .de_analytical_bridge(composition,directory,"publication","--inputs",
                       list(files=as.list(files),evidence=evidence))
}

ChartSeries <- function(name, values) list(name=name,values=as.list(values))
ChartSlideParams <- function(id, categories, series, kind="bar", category_title=NULL,
                             value_title=NULL) {
 list(id=id,categories=as.list(categories),series=series,kind=kind,
      category_title=category_title,value_title=value_title)
}
TableSlideParams <- function(id, columns, rows) {
 list(id=id,columns=as.list(columns),rows=lapply(rows,as.list))
}
TextSlideParams <- function(id, paragraphs, font_size=15L, bold_first=FALSE) {
 list(id=id,paragraphs=as.list(paragraphs),font_size=font_size,bold_first=bold_first)
}
ExportCompositionSlides <- function(composition, path, representations) {
 result <- .de_analytical_bridge(composition,path,"analytical","--representations",representations)
 invisible(result$path)
}
