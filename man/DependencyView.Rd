\name{DependencyView}
\alias{DependencyView}
\title{Make a native view of declared dependencies}
\description{Create an editable scope around selected targets with the exact supplied dependency links and their native records.}
\usage{DependencyView(document, edges, targets, id, title = NULL,
  direction = "prerequisites", prerequisite_end = "source", node = "node", timeout = 60)}
\arguments{
\item{document}{One native Diagram.}
\item{edges}{Explicit directed dependency identities.}
\item{targets}{One or more explicit target identities. Use a list for mixed types.}
\item{id}{Distinct identity for the derived view.}
\item{title}{Optional view title.}
\item{direction}{Select prerequisites, dependents or both.}
\item{prerequisite_end}{Either source or target for the declared relationships.}
\item{node}{Node.js executable.}
\item{timeout}{Positive timeout in seconds.}
}
\value{A list with the detached native document and a scope receipt.}
