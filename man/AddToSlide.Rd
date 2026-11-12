\name{AddToSlide}
\alias{AddToSlide}
\title{Add a diagram to an existing slide}
\description{Writes editable shapes and attached connectors for one diagram into a frame on an existing slide. R validates the arguments and runs the installed Python diagramengine[slides] implementation. The returned manifest uses contract slides/1 and records executor python.}
\usage{AddToSlide(document, slide, PptxFrameParams, SlideExportParams = DiagramEngine::SlideExportParams())}
\arguments{
\item{document}{Validated native Diagram value.}
\item{slide}{A SlideTargetParams pointing at an existing presentation and slide.}
\item{PptxFrameParams}{Component box in EMU.}
\item{SlideExportParams}{Slide options. The default asks for a picture only when a native mapping is unavailable.}
}
\value{The slides/1 manifest. The Python process writes the presentation.}
