\name{Node}
\alias{Node}
\title{Node diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{Node(id, label = "", NodeParams = NULL, NodeStyleParams = NULL, ImageParams = NULL, NodeContentParams = NULL, ports = list(), metadata = NULL, BpmnParams = NULL) }
\arguments{
\item{BpmnParams}{Optional typed BPMN authoring fields. Supplied fields update the native BPMN record.}
\item{id}{Typed id value. See docs/API.md and schema.json for choices and bounds.}
\item{label}{Typed label value. See docs/API.md and schema.json for choices and bounds.}
\item{NodeParams}{Named typed configuration constructor; supplied records replace that configuration.}
\item{NodeStyleParams}{Named typed configuration constructor; supplied records replace that configuration.}
\item{ImageParams}{Named typed configuration constructor; supplied records replace that configuration.}
\item{NodeContentParams}{Named typed configuration constructor; supplied records replace that configuration.}
\item{ports}{Typed ports value. See docs/API.md and schema.json for choices and bounds.}
\item{metadata}{Named list of supplied finite JSON metadata; use lists for arrays.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}
