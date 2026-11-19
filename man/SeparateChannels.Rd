\name{SeparateChannels}
\alias{SeparateChannels}
\title{Propose separated automatic connector channels}
\usage{
SeparateChannels(document, ids, node = "node", timeout = 60)
}
\arguments{
\item{document}{A native DiagramEngine diagram or saved path.}
\item{ids}{One to 128 distinct typed edge identities. Use a list for mixed numeric and character identities.}
\item{node}{Node.js 18 or later executable.}
\item{timeout}{Maximum host operation time in seconds.}
}
\description{Propose spaced named attachment ports on selected automatic endpoints when the canonical route evidence improves. An unchanged result retains the exact supplied geometry.}
\value{A named list with a detached \code{document}, \code{status}, generated \code{attachments}, and \code{before} and \code{after} route metrics.}
\details{The existing orthogonal router measures collinear overlap, perpendicular crossings, and obstacle contacts. The operation preserves existing named ports, manual waypoints and nonselected paths. It refuses selected pinned or protected edges, unsupported automatic endpoint shapes, and incomplete route assessments. The diagram must contain at most 2,000 orthogonal edges between distinct nodes. Preview the resulting native document at its intended display size.}
