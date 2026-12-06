\name{Code}
\alias{Code}
\title{Code diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{Code(document, language = "r", mode = "concise") }
\arguments{
\item{document}{A validated native diagram, a document, or a DiagramEngineScene3D record.}
\item{language}{Readable source language: r or python. Scene3D uses the same constructor names and argument order in both.}
\item{mode}{Source mode: concise omits equal defaults; complete emits every persistent field. Both reconstruct the record. A Scene3D field that would be dropped or rewritten is an error.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}
