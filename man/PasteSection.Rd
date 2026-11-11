\name{PasteSection}
\alias{PasteSection}
\title{Paste a reusable diagram section}
\usage{PasteSection(document, section, x = NULL, y = NULL, node = "node", timeout = 60)}
\arguments{
\item{document}{The destination native diagram.}
\item{section}{A native diagram, typically returned by CopySection.}
\item{x,y}{Optional finite coordinates for the top-left of the pasted root nodes. Supply both or neither.}
\item{node}{Node.js 18 or later executable.}
\item{timeout}{Positive operation timeout in seconds.}
}
\description{Paste with fresh identities while preserving nested parent links, named ports, internal edges, styles and metadata. The destination diagram and its existing records are retained.}
\value{A detached native diagram.}
