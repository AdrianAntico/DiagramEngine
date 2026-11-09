\name{Diagram}
\alias{Diagram}
\title{Diagram diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{Diagram(nodes = list(), edges = list(), id = NULL, title = "Untitled diagram", ThemeParams = NULL, LayoutParams = NULL, EditorParams = NULL, InteractionParams = NULL, ViewportParams = NULL, metadata = NULL) }
\arguments{
\item{nodes}{Typed nodes value. See docs/API.md and schema.json for choices and bounds.}
\item{edges}{Typed edges value. See docs/API.md and schema.json for choices and bounds.}
\item{id}{Typed id value. See docs/API.md and schema.json for choices and bounds.}
\item{title}{Typed title value. See docs/API.md and schema.json for choices and bounds.}
\item{ThemeParams}{Named typed configuration constructor; supplied records replace that configuration.}
\item{LayoutParams}{Named typed configuration constructor; supplied records replace that configuration.}
\item{EditorParams}{Named typed configuration constructor; supplied records replace that configuration.}
\item{InteractionParams}{Named typed configuration constructor; supplied records replace that configuration.}
\item{ViewportParams}{Named typed configuration constructor; supplied records replace that configuration.}
\item{metadata}{Named list of supplied finite JSON metadata; use lists for arrays.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}

