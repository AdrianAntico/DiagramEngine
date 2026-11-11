\name{MoveSection}
\alias{MoveSection}
\title{Move sibling shapes together while retaining their connections}
\usage{MoveSection(document, ids, parent = NULL, x = NULL, y = NULL, node = "node", timeout = 60)}
\arguments{
\item{document}{A native diagram.}
\item{ids}{Distinct sibling node identities. Use a list for mixed types.}
\item{parent}{Destination group identity, or NULL for the diagram root.}
\item{x,y}{Optional destination-local top-left coordinates of the section. Supply both or neither.}
\item{node}{Node.js 18 or later executable.}
\item{timeout}{Positive operation timeout in seconds.}
}
\description{Move the section as a unit. Its descendants, named ports, and internal and external connectors retain their identities. The destination must have space clear of its sibling shapes.}
\value{A detached native diagram.}
