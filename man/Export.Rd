\name{Export}
\alias{Export}
\title{Export diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{Export(document, path, format = NULL) }
\arguments{
\item{document}{Validated native Diagram value.}
\item{path}{Local output path.}
\item{format}{Typed format value. See docs/API.md and schema.json for choices and bounds.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}

