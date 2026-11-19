\name{ExportPublicationReview}
\alias{ExportPublicationReview}
\title{Export a review of a proposed publication refresh}
\usage{ExportPublicationReview(previous, proposal, path)}
\arguments{
  \item{previous}{The native multi-scale book supplied as the base for refresh.}
  \item{proposal}{A result from \code{RefreshPublication}.}
  \item{path}{File path for the standalone review HTML.}
}
\description{Show exact source and replayed changes, changed page links, and conflicts in the native reader.}
\details{A ready proposal opens the proposed book. A refusal opens the previous book with its conflict. Saving or printing from the review exports the book, excluding the separate review data. The review HTML itself includes before and after values.}
\value{The output path.}
