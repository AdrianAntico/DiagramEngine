\name{InsertStep}
\alias{InsertStep}
\title{Insert a node into a directed connection}
\description{Split an existing connection into two in a detached diagram. The upstream segment retains the original connection identity, caption and metadata.}
\usage{
InsertStep(document, connection, step, next_id, input_port = NULL,
  output_port = NULL, node = "node", timeout = 60, make_room = FALSE)
}
\arguments{
\item{document}{A native diagram.}
\item{connection}{Identity of the directed connection to split.}
\item{step}{A new \code{Node()} record. Set both coordinates for manual placement, or leave both unset for placement among siblings.}
\item{next_id}{Unused identity for the downstream connection.}
\item{input_port,output_port}{Port names on the new node. Use matching declared types when the original endpoints are typed.}
\item{node}{Node.js 18 or later executable.}
\item{timeout}{Positive operation timeout in seconds.}
\item{make_room}{Explicitly allow shifting the minimum downstream run in an aligned, same-container process.}
}
\value{The updated native diagram. The supplied document and node remain unchanged.}
\details{Automatic placement tests a bounded set of positions and refuses if they are occupied. Across containers, automatic placement uses the nearest shared parent or the diagram root if a clear position exists. Explicit coordinates may select a different parent. The downstream segment inherits routing and line style. Its caption and metadata start empty.}
