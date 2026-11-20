\name{CompareRevisions}
\alias{CompareRevisions}
\alias{ReconcileRevisions}
\title{Review native diagram revisions}
\usage{
CompareRevisions(before, after, node = "node", timeout = 60)
ReconcileRevisions(base, reviewed, incoming, node = "node", timeout = 60,
  decisions = NULL)
}
\arguments{
  \item{before,after}{Native revisions of the same diagram, or paths accepted by \code{Open}.}
  \item{base}{Common saved native revision.}
  \item{reviewed}{Native revision with reviewed edits made against \code{base}.}
  \item{incoming}{Native revision on which to propose the reviewed edits.}
  \item{node}{Node.js 18 or later executable.}
  \item{timeout}{Positive process timeout in seconds.}
  \item{decisions}{Optional list of current conflict receipts and a choice of
    \code{"visual"} or \code{"source"}. Use \code{list(conflict = result$conflict, choice = "visual")} for each choice.}
}
\value{
\code{CompareRevisions} returns a list of typed native additions, removals, field changes and reorders.
\code{ReconcileRevisions} returns \code{status}, \code{document}, \code{changes} and \code{conflict}.
A ready proposal contains a validated detached diagram. A conflict gives the first reason and leaves the document null.
}
\description{
Compare diagrams by their native identities, or replay compatible reviewed changes over an incoming revision from a shared base. Input files and documents are unchanged.
}
