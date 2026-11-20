\name{Group}
\alias{Group}
\alias{Ungroup}
\title{Group or ungroup native diagram nodes}
\description{Create or remove an editable group while preserving surviving nodes' world positions and connections.}
\usage{
Group(document, ids, id, label = "Group", node = "node", timeout = 60)
Ungroup(document, ids, node = "node", timeout = 60)
}
\arguments{
\item{document}{A native diagram.}
\item{ids}{An explicit list or vector of typed node identities.}
\item{id}{The new group identity.}
\item{label}{The new group label.}
\item{node}{The Node.js executable for the shared native operation.}
\item{timeout}{The native operation timeout in seconds.}
}
\details{Grouping siblings keeps their common parent. Ungrouping a frame with direct connections refuses. Reattach or remove those connections explicitly before ungrouping. Read-only diagrams and protected Studio layers refuse edits.}
\value{A detached native diagram.}
