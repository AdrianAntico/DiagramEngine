\name{Arrange}
\alias{Arrange}
\title{Arrange diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{Arrange(document, ids = NULL, fixed = list(), LayoutParams = NULL, node = "node", timeout = 60) }
\arguments{
\item{document}{Validated native Diagram value.}
\item{ids}{Typed ids value. See docs/API.md and schema.json for choices and bounds.}
\item{fixed}{Typed fixed value. See docs/API.md and schema.json for choices and bounds.}
\item{LayoutParams}{Named typed configuration constructor; supplied records replace that configuration.}
\item{node}{Typed node value. See docs/API.md and schema.json for choices and bounds.}
\item{timeout}{Typed timeout value. See docs/API.md and schema.json for choices and bounds.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}
