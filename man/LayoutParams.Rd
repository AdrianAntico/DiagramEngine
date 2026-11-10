\name{LayoutParams}
\alias{LayoutParams}
\title{LayoutParams diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{LayoutParams(algorithm = "dagre", direction = "LR", gap = 40, rank_gap = 80, columns = 3, snap = TRUE, grid = 20, fit_groups = TRUE, padding = 28, header = 40) }
\arguments{
\item{algorithm}{Explicit dagre, grid, or elk-layered arrangement. The layered solver includes nested groups and cross-hierarchy connections. Save/Open never runs layout.}
\item{direction}{Typed direction value. See docs/API.md and schema.json for choices and bounds.}
\item{gap}{Typed gap value. See docs/API.md and schema.json for choices and bounds.}
\item{rank_gap}{Typed rank gap value. See docs/API.md and schema.json for choices and bounds.}
\item{columns}{Typed columns value. See docs/API.md and schema.json for choices and bounds.}
\item{snap}{Typed snap value. See docs/API.md and schema.json for choices and bounds.}
\item{grid}{Typed grid value. See docs/API.md and schema.json for choices and bounds.}
\item{fit_groups}{Typed fit groups value. See docs/API.md and schema.json for choices and bounds.}
\item{padding}{Typed padding value. See docs/API.md and schema.json for choices and bounds.}
\item{header}{Typed header value. See docs/API.md and schema.json for choices and bounds.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}

