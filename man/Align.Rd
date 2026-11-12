\name{Align}
\alias{Align}
\title{Align or distribute selected nodes}
\usage{Align(document, ids, mode, node = "node", timeout = 60)}
\arguments{
\item{document}{A native diagram.}
\item{ids}{Distinct typed node identities. Use a list to mix strings and integers.}
\item{mode}{One of left, right, top, bottom, center-x, center-y, distribute-x or distribute-y.}
\item{node}{Node.js 18 or later executable.}
\item{timeout}{Positive operation timeout in seconds.}
}
\description{Align explicit nodes along one axis, or distribute at least three nodes with equal gaps. Nodes inside a parent stay within the applicable boundary. A group and its descendants are selected separately. Internal manual waypoints follow the rigid translation of their group.}
\value{A detached native diagram.}
