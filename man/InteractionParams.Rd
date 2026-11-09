\name{InteractionParams}
\alias{InteractionParams}
\title{InteractionParams diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{InteractionParams(min_zoom = 0.15, max_zoom = 3, pan = TRUE, selection = TRUE, connectable = TRUE) }
\arguments{
\item{min_zoom}{Typed min zoom value. See docs/API.md and schema.json for choices and bounds.}
\item{max_zoom}{Typed max zoom value. See docs/API.md and schema.json for choices and bounds.}
\item{pan}{Typed pan value. See docs/API.md and schema.json for choices and bounds.}
\item{selection}{Typed selection value. See docs/API.md and schema.json for choices and bounds.}
\item{connectable}{Typed connectable value. See docs/API.md and schema.json for choices and bounds.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}

