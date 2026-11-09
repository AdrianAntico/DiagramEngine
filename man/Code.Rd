\name{Code}
\alias{Code}
\title{Code diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{Code(document, language = "r") }
\arguments{
\item{document}{Validated native Diagram value.}
\item{language}{Readable source language: r or python.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}

