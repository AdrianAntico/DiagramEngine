\name{EditorParams}
\alias{EditorParams}
\title{EditorParams diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{EditorParams(editable = TRUE, toolbar = TRUE, inspector = TRUE, minimap = TRUE, height = 680, palette = TRUE, grid_visible = TRUE, guides = TRUE) }
\arguments{
\item{editable}{Typed editable value. See docs/API.md and schema.json for choices and bounds.}
\item{toolbar}{Typed toolbar value. See docs/API.md and schema.json for choices and bounds.}
\item{inspector}{Typed inspector value. See docs/API.md and schema.json for choices and bounds.}
\item{minimap}{Typed minimap value. See docs/API.md and schema.json for choices and bounds.}
\item{height}{Typed height value. See docs/API.md and schema.json for choices and bounds.}
\item{palette}{Typed palette value. See docs/API.md and schema.json for choices and bounds.}
\item{grid_visible}{Typed grid visible value. See docs/API.md and schema.json for choices and bounds.}
\item{guides}{Typed guides value. See docs/API.md and schema.json for choices and bounds.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}

