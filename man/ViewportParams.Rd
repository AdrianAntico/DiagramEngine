\name{ViewportParams}
\alias{ViewportParams}
\title{ViewportParams diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{ViewportParams(x = 0, y = 0, zoom = 1) }
\arguments{
\item{x}{Typed x value. See docs/API.md and schema.json for choices and bounds.}
\item{y}{Typed y value. See docs/API.md and schema.json for choices and bounds.}
\item{zoom}{Typed zoom value. See docs/API.md and schema.json for choices and bounds.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}

