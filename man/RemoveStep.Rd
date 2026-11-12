\name{RemoveStep}
\alias{RemoveStep}
\title{Remove a linear process step and reconnect its neighbors}
\usage{RemoveStep(document, node_id, node = "node", timeout = 60, compact = FALSE)}
\arguments{
\item{document}{A native diagram.}
\item{node_id}{Typed identity of the process step to remove.}
\item{node}{Node.js 18 or later executable.}
\item{compact}{Close the resulting gap in a forward, aligned lane.}
\item{timeout}{Positive operation timeout in seconds.}
}
\description{Join two directed connections around a linear step within one container. Keep the upstream identity and style and the outer endpoint ports. Merge compatible captions and metadata. Ambiguous, type-changing, and cross-container reconnections require an explicit edit.}
\value{A detached native diagram.}
