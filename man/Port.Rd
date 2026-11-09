\name{Port}
\alias{Port}
\title{Port diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{Port(id, side = "right", offset = 0.5, label = "", direction = "both") }
\arguments{
\item{id}{Typed id value. See docs/API.md and schema.json for choices and bounds.}
\item{side}{Typed side value. See docs/API.md and schema.json for choices and bounds.}
\item{offset}{Typed offset value. See docs/API.md and schema.json for choices and bounds.}
\item{label}{Typed label value. See docs/API.md and schema.json for choices and bounds.}
\item{direction}{Typed direction value. See docs/API.md and schema.json for choices and bounds.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}

