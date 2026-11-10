\name{Arrange}
\alias{Arrange}
\title{Explicit graph arrangement with the shared layout kernel}
\description{Runs the bundled Dagre/grid/ELK solver via Node.js18 or later. Returns a new validated document; does not mutate the caller, run on Save/Open, or replace the renderer.}
\usage{Arrange(document, ids = NULL, fixed = list(), LayoutParams = NULL, node = "node", timeout = 60)}
\arguments{
\item{document}{A native diagram.}
\item{ids}{Optional typed sibling identities. Lists preserve mixed numeric/string IDs.}
\item{fixed}{Sibling anchors preserved during this explicit operation.}
\item{LayoutParams}{Optional complete named layout configuration.}
\item{node}{Node.js executable name or absolute path.}
\item{timeout}{Positive process timeout in seconds.}
}
\value{A new native diagram with explicit geometry.}
