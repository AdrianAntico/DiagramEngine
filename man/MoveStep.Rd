\name{MoveStep}
\alias{MoveStep}
\title{Move a linear step into a chosen connection}
\usage{MoveStep(document, node_id, connection, make_room = FALSE, node = "node", timeout = 60, compact_origin = FALSE)}
\arguments{
\item{document}{A native diagram.}
\item{node_id}{The typed identity of a linear process step.}
\item{connection}{The typed identity of a distinct destination connection.}
\item{make_room}{Whether to use the existing aligned room-making operation at the destination.}
\item{compact_origin}{Whether to close the gap in the original aligned lane as part of the same move.}
\item{node}{Node.js 18 or later executable.}
\item{timeout}{Positive operation timeout in seconds.}
}
\description{Reconnect the old neighbors and insert the step into the explicitly chosen connection. Retain step and connector identities and matching named ports. Connections with authored annotations or metadata require explicit edits.}
\value{A detached native diagram.}
