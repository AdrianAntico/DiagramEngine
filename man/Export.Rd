\name{Export}
\alias{Export}
\title{Export diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{Export(document, path, format = NULL, mode = "author", node = "node", timeout = 60, PptxFrameParams = NULL, SlideExportParams = NULL) }
\arguments{
\item{document}{Validated native Diagram value.}
\item{path}{Local output path. Native PowerPoint also writes a .diagram.json source companion. A Scene3D PowerPoint does not.}
\item{format}{Host format: json, html, pptx, python or r. SVG and PNG of a native diagram are browser operations. A Scene3D record also exports svg, pdf, and pptx of its 2D sheets. R PowerPoint for a native diagram requires optional zip.}
\item{mode}{Typed mode value. See docs/API.md and schema.json for choices and bounds.}
\item{node}{Typed node value. See docs/API.md and schema.json for choices and bounds.}
\item{timeout}{Typed timeout value. See docs/API.md and schema.json for choices and bounds.}
\item{PptxFrameParams}{Optional frame in EMU. NULL keeps the qualified native PowerPoint writer. A frame uses the Python slides contract.}
\item{SlideExportParams}{Optional slide options. NULL with a NULL frame keeps the qualified native writer.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}
