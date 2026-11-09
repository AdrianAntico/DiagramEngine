\name{ImageParams}
\alias{ImageParams}
\title{ImageParams diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{ImageParams(src = "", alt = "", fit = "contain") }
\arguments{
\item{src}{Typed src value. See docs/API.md and schema.json for choices and bounds.}
\item{alt}{Typed alt value. See docs/API.md and schema.json for choices and bounds.}
\item{fit}{Typed fit value. See docs/API.md and schema.json for choices and bounds.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}

