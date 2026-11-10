\name{Render}
\alias{Render}
\title{Render diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{Render(document, assets = TRUE, mode = "author") }
\arguments{
\item{mode}{Presentation mode: "author" (default) or "reader". Reader disables native editing and suppresses authoring UI without changing the canonical document. Export accepts mode only for HTML. Not authentication.}
\item{document}{Validated native Diagram value.}
\item{assets}{Typed assets value. See docs/API.md and schema.json for choices and bounds.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}

