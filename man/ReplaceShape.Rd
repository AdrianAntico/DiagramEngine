\name{ReplaceShape}
\alias{ReplaceShape}
\title{Change a basic node shape without changing its connections}
\usage{ReplaceShape(document, node_id, shape, node = "node", timeout = 60)}
\arguments{
\item{document}{A native diagram.}
\item{node_id}{The typed identity of a plain node.}
\item{shape}{One of rectangle, roundrect, ellipse, diamond, document or database.}
\item{node}{Node.js 18 or later executable.}
\item{timeout}{Positive operation timeout in seconds.}
}
\description{Change the shape of a basic plain node. Its identity, bounds, content, style, metadata and attached connections are preserved.}
\value{A detached native diagram.}
