\name{Import}
\alias{Import}
\title{Import an editable diagram}
\description{Import supported structures from Mermaid, directed DOT, diagrams.net, or a bounded Visio VSDX drawing into a native DiagramEngine document.}
\usage{Import(path, format = NULL, preserve = TRUE, node = "node", timeout = 60, page = NULL)}
\arguments{
\item{path}{Local input file.}
\item{format}{One of \code{mermaid}, \code{dot}, \code{drawio}, or \code{vsdx}. A null value uses the file extension.}
\item{preserve}{Restore a valid exact native companion when present. VSDX is a structural import.}
\item{node}{Node.js executable.}
\item{timeout}{Maximum host execution time in seconds.}
\item{page}{Exact Visio page name for VSDX. A drawing with multiple pages requires an explicit name.}
}
\value{An editable native diagram. Unsupported source structures raise a diagnostic.}
