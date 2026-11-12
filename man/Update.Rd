\name{Update}
\alias{Update}
\title{Update diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{Update(document, target = NULL, kind = "node", label = NULL, title = NULL, source_id = NULL, target_id = NULL, NodeParams = NULL, NodeStyleParams = NULL, ImageParams = NULL, NodeContentParams = NULL, ports = NULL, EdgeParams = NULL, EdgeStyleParams = NULL, metadata = NULL, nodes = NULL, edges = NULL, remove_nodes = list(), remove_edges = list(), cascade = FALSE, ThemeParams = NULL, LayoutParams = NULL, EditorParams = NULL, InteractionParams = NULL, ViewportParams = NULL, BpmnParams = NULL) }
\arguments{
\item{BpmnParams}{Optional typed BPMN authoring fields. Supplied fields update the native BPMN record.}
\item{document}{Validated native Diagram value.}
\item{target}{Exact typed identity of the node or edge to edit or inspect.}
\item{kind}{Node or edge namespace.}
\item{label}{Typed label value. See docs/API.md and schema.json for choices and bounds.}
\item{title}{Typed title value. See docs/API.md and schema.json for choices and bounds.}
\item{source_id}{Typed source id value. See docs/API.md and schema.json for choices and bounds.}
\item{target_id}{Typed target id value. See docs/API.md and schema.json for choices and bounds.}
\item{NodeParams}{Named typed configuration constructor; supplied records replace that configuration.}
\item{NodeStyleParams}{Named typed configuration constructor; supplied records replace that configuration.}
\item{ImageParams}{Named typed configuration constructor; supplied records replace that configuration.}
\item{NodeContentParams}{Named typed configuration constructor; supplied records replace that configuration.}
\item{ports}{Typed ports value. See docs/API.md and schema.json for choices and bounds.}
\item{EdgeParams}{Named typed configuration constructor; supplied records replace that configuration.}
\item{EdgeStyleParams}{Named typed configuration constructor; supplied records replace that configuration.}
\item{metadata}{Named list of supplied finite JSON metadata; use lists for arrays.}
\item{nodes}{Typed nodes value. See docs/API.md and schema.json for choices and bounds.}
\item{edges}{Typed edges value. See docs/API.md and schema.json for choices and bounds.}
\item{remove_nodes}{Typed remove nodes value. See docs/API.md and schema.json for choices and bounds.}
\item{remove_edges}{Typed remove edges value. See docs/API.md and schema.json for choices and bounds.}
\item{cascade}{Explicitly remove dependent children and incident edges.}
\item{ThemeParams}{Named typed configuration constructor; supplied records replace that configuration.}
\item{LayoutParams}{Named typed configuration constructor; supplied records replace that configuration.}
\item{EditorParams}{Named typed configuration constructor; supplied records replace that configuration.}
\item{InteractionParams}{Named typed configuration constructor; supplied records replace that configuration.}
\item{ViewportParams}{Named typed configuration constructor; supplied records replace that configuration.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}
