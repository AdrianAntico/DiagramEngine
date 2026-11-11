\name{CopySection}
\alias{CopySection}
\title{Copy a connected section into a native diagram}
\usage{CopySection(document, ids, node = "node", timeout = 60, title = NULL)}
\arguments{
\item{document}{A native diagram.}
\item{ids}{A list or vector of typed node identities. Use a list for mixed identity types.}
\item{node}{Node.js 18 or later executable.}
\item{timeout}{Positive operation timeout in seconds.}
\item{title}{Optional component title, up to 120 characters. The source title is retained when omitted.}
}
\description{Copy the selected nodes, all their descendants, and edges internal to the selection. Edges to unselected nodes stay in the source. The result can be saved, reopened, or pasted using PasteSection.}
\value{A detached native diagram.}
