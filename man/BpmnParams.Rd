\name{BpmnParams}
\alias{BpmnParams}
\title{BPMN authoring properties}
\description{Configure process roles, gateway direction, default flows, conditions and literal timer durations on the existing native BPMN record.}
\usage{
BpmnParams(role = NULL, gateway_direction = NULL, default_flow = NULL,
           condition = NULL, documentation = NULL, duration = NULL)
}
\arguments{
\item{role}{Node role. Lane, participant, task, userTask, manualTask or serviceTask.}
\item{gateway_direction}{Unspecified, Converging, Diverging or Mixed.}
\item{default_flow}{Identity of an outgoing unconditional sequence flow.}
\item{condition}{Literal condition for a sequence flow.}
\item{documentation}{Literal BPMN documentation on a node or flow.}
\item{duration}{Positive literal day/time duration for an intermediate timer catch event.}
}
\value{Typed configuration for \code{Node}, \code{Edge} or targeted \code{Update}. NULL fields are omitted.}
