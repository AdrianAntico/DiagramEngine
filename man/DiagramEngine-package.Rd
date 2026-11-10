\name{DiagramEngine-package}
\alias{DiagramEngine}
\alias{DiagramEngine-package}
\docType{package}
\title{DiagramEngine: Typed Technical Diagrams and Native Visual Authoring}
\description{Create diagrams from explicit nodes and edges, edit them in the standalone browser, and reconstruct the edited canonical document with readable R or Python code.}
\details{Start with \code{Diagram(nodes = list(Node("source", "Prepared source"), Node("review", "Review")), edges = list(Edge("e", "source", "review")))}.
Use \code{Discover()} for installed public signatures and \code{Discover("NodeParams")} for named configuration fields. Technical compartments use \code{NodeContentParams}; named ports use \code{Port}. Arrange is explicit. Inspect before targeted Update; stable typed identities and supplied relationships remain authoritative. Save/Open native JSON and Code reconstruct editable diagrams. Export supports standalone HTML, native editable PowerPoint and bounded foreign formats. SVG/PNG are browser operations. Reader mode preserves navigation without visual editing. No scientific relationships or numerical results are inferred.}
\seealso{\code{\link{Discover}}, \code{\link{Diagram}}, \code{\link{Node}}, \code{\link{Edge}}, \code{\link{Update}}, \code{\link{Code}}, \code{\link{Export}}}
