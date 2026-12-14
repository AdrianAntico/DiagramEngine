\name{AddToSlide}
\alias{AddToSlide}
\title{Add a diagram to an existing slide}
\description{Writes editable shapes and attached connectors for one diagram into a frame on an existing slide. Connectors and their labels are slide-level shapes with absolute positions. Nodes, pictures, the title and container groups stay in the component group. Moving that group does not move the connectors. Impress keeps the declared glue, so a fresh open places the ends on the nodes. Impress can rewrite the stored path of a backward curve inside a nested container on that group move; the site index and the named ends stay. R validates the arguments and runs the installed Python diagramengine[slides] implementation. The returned manifest uses contract slides/1.1, sets connectors_hoisted, and records executor python.}
\usage{AddToSlide(component, slide, PptxFrameParams, SlideExportParams = DiagramEngine::SlideExportParams())}
\arguments{
\item{component}{Validated native Diagram value.}
\item{slide}{A SlideTargetParams pointing at an existing presentation and slide.}
\item{PptxFrameParams}{Component box in EMU.}
\item{SlideExportParams}{Slide options. The default asks for a picture only when a native mapping is unavailable.}
}
\value{The slides/1.1 manifest. Connector and edge-label objects include parent "slide". The Python process writes the presentation.}
