\name{ReviewRoutes}
\alias{ReviewRoutes}
\alias{SeparateCaptions}
\title{Review native routes and separate connection captions}
\usage{
ReviewRoutes(document, node = "node", timeout = 60)
SeparateCaptions(document, ids = NULL, node = "node", timeout = 60)
}
\arguments{
\item{document}{A native DiagramEngine diagram or saved path.}
\item{ids}{Distinct typed connection identities. Use a list for mixed numeric and character identities. Omit to select every eligible caption.}
\item{node}{Node.js 18 or later executable.}
\item{timeout}{Maximum host operation time in seconds.}
}
\description{Reuse the native orthogonal route and caption review from Studio in a detached host workflow. Caption bounds use library estimates.}
\value{\code{ReviewRoutes} returns typed canonical paths, coverage, intersections, collinear overlaps and caption conflicts. \code{SeparateCaptions} returns a detached \code{document} with only selected caption offsets changed and a receipt containing \code{moved}, \code{remaining}, and \code{routeReviewComplete}.}
\details{The review includes the authored diagram, including hidden layers. It reports non-orthogonal edges, self-loops and exceeded review bounds as unassessed. Review findings do not infer junctions or change connectivity. For caption separation, hidden and locked layers and read-only documents retain Studio's editing restrictions. Each separation request accepts up to 500 captions.}
