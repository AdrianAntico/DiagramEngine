\name{Port}
\alias{Port}
\title{Port diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{Port(id, side = "right", offset = 0.5, label = "", direction = "both", value_type = "", max_connections = NULL) }
\arguments{
\item{id}{Typed id value. See docs/API.md and schema.json for choices and bounds.}
\item{side}{Typed side value. See docs/API.md and schema.json for choices and bounds.}
\item{offset}{Typed offset value. See docs/API.md and schema.json for choices and bounds.}
\item{label}{Typed label value. See docs/API.md and schema.json for choices and bounds.}
\item{direction}{Typed direction value. See docs/API.md and schema.json for choices and bounds.}
\item{value_type}{Literal declared type; nonempty types on both named endpoints must match. Empty means unspecified. Does not infer or execute data flow.}
\item{max_connections}{Maximum distinct edges incident on this named port. NULL is unlimited; zero blocks this port. Default node connections are separate and untyped.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}
