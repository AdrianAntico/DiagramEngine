\name{Rename}
\alias{Rename}
\title{Rename diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{Rename(document, target, new_id, kind = "node") }
\arguments{
\item{document}{Validated native Diagram value.}
\item{target}{Exact typed identity of the node or edge to edit or inspect.}
\item{new_id}{Typed new id value. See docs/API.md and schema.json for choices and bounds.}
\item{kind}{Node or edge namespace.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}

