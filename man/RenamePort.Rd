\name{RenamePort}
\alias{RenamePort}
\title{Rename a named port and keep its attached connections}
\usage{RenamePort(document, node_id, port_id, new_id, node = "node", timeout = 60)}
\arguments{
  \item{document}{One native diagram or its saved path.}
  \item{node_id}{The typed identity of the node that owns the port.}
  \item{port_id}{The existing named port ID on that node.}
  \item{new_id}{The new, unique native named port ID.}
  \item{node}{Node.js 18 or later executable.}
  \item{timeout}{Positive host operation timeout in seconds.}
}
\description{Return a detached native diagram with the port and every matching original attachment renamed together.}
\details{The operation preserves typed node and connection identities, geometry, port constraints, authored waypoints, and supplied values. Applied through the browser inspector, the edit is one undoable action.}
\value{The edited native diagram.}
