\name{FitContainers}
\alias{FitContainers}
\title{Fit containers in a detached native diagram}
\description{Set group bounds around their children using the Studio Fit containers operation.}
\usage{FitContainers(document, ids = NULL, node = "node", timeout = 60)}
\arguments{
\item{document}{A native Diagram value or native diagram file.}
\item{ids}{Distinct selected group identities. Use a list for mixed numeric and string identities. NULL fits all groups deepest first.}
\item{node}{Node.js executable.}
\item{timeout}{Positive timeout in seconds.}
}
\details{The operation fits direct child bounds using the current layout padding and header settings. It keeps leaf world positions, connector records, and authored waypoints. Group origins and local child coordinates can change together. Explicit selections cannot contain both a group and one of its descendants. Empty groups retain their existing bounds. Review derived routes and caption extents after fitting.}
\value{A detached native Diagram.}
