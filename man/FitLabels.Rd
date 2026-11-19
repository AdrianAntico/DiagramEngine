\name{FitLabels}
\alias{FitLabels}
\title{Fit labels in a detached native diagram}
\description{Size native labels with the same geometry operation as the Studio Fit labels control.}
\usage{FitLabels(document, ids = NULL, node = "node", timeout = 60)}
\arguments{
\item{document}{A native Diagram value.}
\item{ids}{Distinct selected shape identities. Use a list for mixed numeric and string identities. NULL sizes all labels.}
\item{node}{Node.js executable.}
\item{timeout}{Positive timeout in seconds.}
}
\details{The detached operation estimates font measurements, preserves local positions and expands an already containing group when needed. It refuses a new group overlap. Review the final rendered output at the intended size.}
\value{A detached native Diagram.}
