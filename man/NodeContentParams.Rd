\name{NodeContentParams}
\alias{NodeContentParams}
\title{Technical node semantics and editable compartments}
\description{Persistent literal content in the canonical native model. UML-class, ERD-entity, service and BPMN-task nodes support separate header/details/footer compartments. BPMN start/end/gateway roles have bounded shape and connectivity checks, not full BPMN execution or standards conformance.}
\usage{NodeContentParams(kind = "plain", details = "", footer = "", stereotype = "")}
\arguments{
\item{kind}{plain, uml-class, erd-entity, service, bpmn-task, bpmn-start, bpmn-end, or bpmn-gateway.}
\item{details}{Literal multiline properties or body. No expression evaluation or inferred field types.}
\item{footer}{Literal multiline methods, keys or supplemental body.}
\item{stereotype}{Literal header annotation; displayed between guillemets.}
}
\value{A named typed configuration for Node and targeted Update. Omitted NodeParams receive appropriate initial shape and dimensions; explicit geometry remains caller-owned. Fit labels is an explicit browser operation.}
