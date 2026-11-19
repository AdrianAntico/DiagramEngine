\name{AnalyzeDependencies}
\alias{AnalyzeDependencies}
\title{Analyze explicitly declared diagram dependencies}
\usage{
AnalyzeDependencies(document, edges, targets = NULL,
  prerequisite_end = "source", node = "node", timeout = 60, structure = FALSE)
}
\arguments{
\item{document}{A native DiagramEngine diagram or saved path. Select an individual page of a multi-page document.}
\item{edges}{An unnamed vector or list of directed edge identities to treat as dependencies. Use a list for mixed numeric and character identities.}
\item{targets}{An unnamed vector or list of target node identities. \code{NULL} scopes the analysis to all declared endpoints.}
\item{prerequisite_end}{The edge endpoint representing a prerequisite, \code{"source"} or \code{"target"}.}
\item{node}{Node.js 18 or later executable.}
\item{structure}{Include orphaned components, cross-subsystem edges, and a bounded search for critical reachability edges.}
\item{timeout}{Maximum host operation time in seconds.}
}
\description{Return a read-only dependency analysis over selected relationships. The operation preserves the exact native diagram and evaluates no node content or metadata.}
\value{A named list with typed edge identities, targets, required identities, shortest-hop path witnesses, cycle witnesses and a deterministic prerequisite-first plan. The plan is \code{NULL} when a cycle blocks the target closure.}
