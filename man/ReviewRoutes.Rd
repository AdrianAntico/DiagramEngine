\name{ReviewRoutes}
\alias{ReviewRoutes}
\alias{SeparateCaptions}
\title{Review native routes and separate connection captions}
\usage{
ReviewRoutes(document, node = "node", timeout = 60)
SeparateCaptions(document, ids = NULL, node = "node", timeout = 60,
  attach_to_route = FALSE)
}
\arguments{
\item{document}{A native DiagramEngine diagram or saved path.}
\item{ids}{Distinct typed connection identities. Use a list for mixed numeric and character identities. Omit to select every eligible caption.}
\item{node}{Node.js 18 or later executable.}
\item{timeout}{Maximum host operation time in seconds.}
\item{attach_to_route}{Also try bringing distant captions nearer their existing orthogonal paths. Defaults to conflict-only placement.}
}
\description{Reuse the native orthogonal route and caption review from Studio in a detached host workflow. Caption bounds use library estimates.}
\value{\code{ReviewRoutes} returns typed canonical paths, coverage, intersections, collinear overlaps and caption conflicts. \code{SeparateCaptions} returns a detached \code{document} with only selected caption offsets changed and a receipt containing \code{moved}, \code{remaining}, and \code{routeReviewComplete}.}
\details{The review includes the authored diagram, including hidden layers. It reports non-orthogonal edges, self-loops and exceeded review bounds as unassessed. Review findings do not infer junctions or change connectivity. For caption separation, hidden and locked layers and read-only documents retain Studio's editing restrictions. Each separation request accepts up to 500 captions.}
\details{Optional route attachment accepts up to 48 orthogonal captions between distinct shapes and can move nearby selected captions a short distance to make room. It respects containing groups, keeps unselected captions fixed, and can leave a distant caption unchanged when space is limited.}
