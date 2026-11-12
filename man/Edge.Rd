\name{Edge}
\alias{Edge}
\title{Edge diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{Edge(id, source, target, label = "", EdgeParams = NULL, EdgeStyleParams = NULL, metadata = NULL, BpmnParams = NULL) }
\arguments{
\item{BpmnParams}{Optional typed BPMN authoring fields. Supplied fields update the native BPMN record.}
\item{id}{Typed id value. See docs/API.md and schema.json for choices and bounds.}
\item{source}{Typed source value. See docs/API.md and schema.json for choices and bounds.}
\item{target}{Exact typed identity of the node or edge to edit or inspect.}
\item{label}{Typed label value. See docs/API.md and schema.json for choices and bounds.}
\item{EdgeParams}{Named typed configuration constructor; supplied records replace that configuration.}
\item{EdgeStyleParams}{Named typed configuration constructor; supplied records replace that configuration.}
\item{metadata}{Named list of supplied finite JSON metadata; use lists for arrays.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}
