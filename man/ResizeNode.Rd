\name{ResizeNode}
\alias{ResizeNode}
\title{Resize a node and optionally make room}
\usage{ResizeNode(document, node_id, width, height, make_room = FALSE,
  fixed = list(), node = "node", timeout = 60)}
\arguments{
\item{document}{A native DiagramEngine document.}
\item{node_id}{The typed identity of the node to resize.}
\item{width,height}{New dimensions in diagram units.}
\item{make_room}{Move newly obstructed siblings when \code{TRUE}.}
\item{fixed}{Optional list of sibling identities that must remain in place.}
\item{node}{Node.js 18 or later executable.}
\item{timeout}{Positive operation timeout in seconds.}
}
\description{Resize in place while preserving existing identities and connections.
Optional room-making keeps the node in its current container, moves only newly
obstructed siblings and refuses if an authored fixed sibling would need to move.}
\value{A new native diagram.}
