\name{Export}
\alias{Export}
\title{Export diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{Export(document, path, format = NULL, mode = "author", node = "node", timeout = 60) }
\arguments{
\item{node}{Node.js18+ executable, required only for host Mermaid/DOT/drawio export.}
\item{timeout}{Maximum interchange compiler process duration in seconds.}
\item{mode}{Presentation mode: "author" (default) or "reader". Reader disables native editing and suppresses authoring UI without changing the canonical document. Export accepts mode only for HTML. Not authentication.}
\item{document}{Validated native Diagram value.}
\item{path}{Local output path; PowerPoint also writes a .diagram.json source companion.}
\item{format}{Host format: json, html, pptx, python or r. SVG/PNG are browser operations. R PowerPoint requires optional zip.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}

