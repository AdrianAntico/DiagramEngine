\name{SourceIndex}
\alias{SourceIndex}
\alias{SourceDecompositionParams}
\alias{DecomposeSource}
\alias{SourceWorkspace}
\alias{ComposeSourcePublication}
\title{Index, decompose, and publish a native source diagram}
\usage{
SourceIndex(document, node = "node", timeout = 60)

SourceDecompositionParams(strategy = "adaptive", max_leaf_nodes = 24L,
                          max_depth = 4L)

DecomposeSource(document,
                SourceDecompositionParams = DiagramEngine::SourceDecompositionParams(),
                node = "node", timeout = 60)

SourceWorkspace(document, plan, component = NULL, node = "node", timeout = 60)

ComposeSourcePublication(document, plan, PublicationParams = NULL, previous = NULL,
                         workspaces = list(), node = "node", timeout = 120)
}
\arguments{
  \item{document}{One native diagram or a path accepted by \code{Open}.}
  \item{SourceDecompositionParams}{Partition settings created with the named constructor.}
  \item{strategy}{One of \code{"adaptive"}, \code{"whole"}, \code{"authored"},
    \code{"source"}, \code{"community"}, or \code{"scc"}.}
  \item{max_leaf_nodes}{Leaf size target, an integer from 2 through 75.}
  \item{max_depth}{Recursive depth bound, an integer from 1 through 8 with the root at depth zero.}
  \item{plan}{The result from \code{DecomposeSource} for the current source.}
  \item{component}{Stable component identity from the plan, or \code{NULL} for its root.}
  \item{PublicationParams}{Optional named viewing frame and page budget. A refresh can use the prior book's saved frame.}
  \item{previous}{Optional previous native source publication, or a path accepted by \code{Open}.}
  \item{workspaces}{List of current leaf workspace receipts with optionally reviewed native diagrams.}
  \item{node}{Node.js 18 or later executable.}
  \item{timeout}{Positive host operation timeout in seconds.}
}
\description{Inspect declared source entities and dependencies, propose recursive work scopes, edit a detached component, and reassemble linked native views.}
\value{SourceIndex returns an evidence index. DecomposeSource returns a partition plan with candidate observations. SourceWorkspace returns a native diagram, its component identity, exact boundary evidence and a fingerprint. ComposeSourcePublication returns a native multi-page document.}
\details{The partition plan and workspace receipts belong to the supplied source. Save native diagrams and books with \code{Save}. Scope boundaries and projected links summarize exact supplied connections. This workflow supplies no inferred runtime behavior.}
