\name{EdgeParams}
\alias{EdgeParams}
\title{EdgeParams diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{EdgeParams(direction = "directed", routing = "curve", arrowhead = "triangle", arrow_size = 8, source_port = NULL, target_port = NULL, z_index = 0, label_offset_x = 0, label_offset_y = 0, waypoints = list()) }
\arguments{
\item{direction}{Typed direction value. See docs/API.md and schema.json for choices and bounds.}
\item{routing}{Typed routing value. See docs/API.md and schema.json for choices and bounds.}
\item{arrowhead}{Typed arrowhead value. See docs/API.md and schema.json for choices and bounds.}
\item{arrow_size}{Typed arrow size value. See docs/API.md and schema.json for choices and bounds.}
\item{source_port}{Typed source port value. See docs/API.md and schema.json for choices and bounds.}
\item{target_port}{Typed target port value. See docs/API.md and schema.json for choices and bounds.}
\item{z_index}{Typed z index value. See docs/API.md and schema.json for choices and bounds.}
\item{label_offset_x}{Typed label offset x value. See docs/API.md and schema.json for choices and bounds.}
\item{waypoints}{An ordered list of up to 64 finite diagram-coordinate pairs. Use, for example, \code{list(c(220, 60), c(380, 90))}. An empty list restores automatic routing.}
\item{label_offset_y}{Typed label offset y value. See docs/API.md and schema.json for choices and bounds.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}
