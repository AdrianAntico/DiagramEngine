\name{ReorderStep}
\alias{ReorderStep}
\title{Swap adjacent interior steps in a linear process}
\usage{ReorderStep(document, node_id, direction, node = "node", timeout = 60)}
\arguments{
\item{document}{A native diagram.}
\item{node_id}{Typed identity of the selected step.}
\item{direction}{Either earlier or later.}
\item{node}{Node.js 18 or later executable.}
\item{timeout}{Positive operation timeout in seconds.}
}
\description{Swap two aligned same-sized interior steps in their existing slots. Preserve their identities and named ports. The operation refuses ambiguous paths and changes to authored connector captions, offsets or metadata.}
\value{A detached native diagram.}
