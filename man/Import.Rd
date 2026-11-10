\name{Import}
\alias{Import}
\title{Import diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{Import(path, format = NULL, preserve = TRUE, node = "node", timeout = 60) }
\arguments{
\item{path}{Local output path.}
\item{format}{Host format: json, html, pptx, python or r. SVG/PNG are browser operations. R PowerPoint requires optional zip.}
\item{preserve}{Typed preserve value. See docs/API.md and schema.json for choices and bounds.}
\item{node}{Typed node value. See docs/API.md and schema.json for choices and bounds.}
\item{timeout}{Typed timeout value. See docs/API.md and schema.json for choices and bounds.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}
