\name{Import}
\alias{Import}
\title{Import supported technical diagram formats}
\description{Parse literal Mermaid flowcharts, directed DOT, or one uncompressed drawio page into the same editable native diagram. Unsupported syntax refuses. Node.js18+ is required for this host operation.}
\usage{Import(path, format = NULL, preserve = TRUE, node = "node", timeout = 60)}
\arguments{
\item{path}{UTF-8 file path.}
\item{format}{mermaid, dot, or drawio; otherwise inferred from the file extension.}
\item{preserve}{Restore the validated exact native companion when the visible body hash matches. A stale companion refuses. FALSE explicitly parses supported external structure with string identities and no inferred scientific metadata.}
\item{node}{Node.js18+ executable.}
\item{timeout}{Maximum host compiler process duration in seconds.}
}
\value{A validated native diagram, editable through all existing operations.}
