\name{ComposePublication}
\alias{ComposePublication}
\alias{RefreshPublication}
\alias{PublicationParams}
\alias{PublicationEditorialParams}
\title{Compose and refresh a multi-scale diagram publication}
\usage{
PublicationParams(width = 1440L, height = 900L, minimum_label = 16L,
                  max_pages = 160L, editorial = NULL)

PublicationEditorialParams(placement = "banner", context = NULL,
                           heading_style = NULL, context_style = NULL)

ComposePublication(document, PublicationParams = DiagramEngine::PublicationParams(),
                   node = "node", timeout = 120)

RefreshPublication(previous, incoming, reviewed = NULL, PublicationParams = NULL,
                   node = "node", timeout = 120, decisions = NULL)
}
\arguments{
  \item{document}{One native diagram or a path accepted by \code{Open}.}
  \item{PublicationParams}{Named target frame and page budget. Refresh uses the saved frame when omitted.}
  \item{width,height}{Integral target width and height in pixels.}
  \item{minimum_label}{Target fitted label size in pixels.}
  \item{max_pages}{Maximum number of pages, including the exact original.}
  \item{editorial}{Optional named layout configuration for editable presentation panels on derived pages.}
  \item{placement}{\code{"banner"} above the graph or \code{"rail"} to its left.}
  \item{context}{Optional overview copy, using 1 to 450 characters.}
  \item{heading_style,context_style}{Optional complete styles created with \code{NodeStyleParams}.}
  \item{previous}{The previous multi-scale publication.}
  \item{incoming}{The newly supplied native source diagram.}
  \item{reviewed}{Optional reviewed revision of the previous source.}
  \item{decisions}{Optional current conflict receipts and choices, as in \code{ReconcileRevisions}.}
  \item{node}{Node.js 18 or later executable.}
  \item{timeout}{Positive host operation timeout in seconds.}
}
\description{Compose editable views, a typed navigation index and an unchanged native appendix. Refresh first reconciles reviewed source edits and can reuse unchanged view layouts.}
\value{ComposePublication returns a native multi-page document. RefreshPublication returns an editable proposal with source and review changes, or a conflict.}
\details{Partitions use authored grouping, supplied topology and viewing dimensions. The requested font size is a planning target.}
