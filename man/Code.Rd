\name{Code}
\alias{Code}
\title{Code diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{Code(document, language = "r", mode = "concise") }
\arguments{
\item{document}{Validated native Diagram value.}
\item{language}{Readable source language: r or python.}
\item{mode}{Source mode: concise omits equal defaults; complete emits every persistent field. Both reconstruct the native document.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}

