\name{TraceBpmn}
\alias{TraceBpmn}
\alias{BpmnDecision}
\alias{BpmnTaskTime}
\title{Trace an explicitly declared BPMN scenario}
\usage{
BpmnDecision(gateway, flows, occurrence = 1L)
BpmnTaskTime(task, milliseconds)
TraceBpmn(document, start = NULL, decisions = list(), task_times = list(),
          max_events = 2000L, node = "node", timeout = 60, include_path = FALSE)
}
\arguments{
  \item{gateway}{Identity of a branching exclusive or inclusive gateway.}
  \item{flows}{An unnamed character vector of selected outgoing sequence-flow IDs.}
  \item{occurrence}{One-based visit number for this gateway.}
  \item{task}{Identity of a declared task.}
  \item{milliseconds}{Nonnegative whole-millisecond scenario duration.}
  \item{document}{A native admitted BPMN diagram or saved path.}
  \item{start}{An explicit start event for a diagram with several starts.}
  \item{decisions}{An unnamed list of \code{BpmnDecision} records.}
  \item{task_times}{An unnamed list of \code{BpmnTaskTime} records.}
  \item{max_events}{Processing limit between one and 20,000 events.}
  \item{node}{Path or name of the Node.js executable.}
  \item{timeout}{Native compiler timeout in seconds.}
  \item{include_path}{Include observed sequence-flow arrival counts.}
}
\value{The outcome, exact logical clock, ordered trace, end events, unresolved decisions, waiting arrivals and pending events.}
\description{Walk a validated BPMN process with a deterministic logical clock. The scenario supplies branch choices and task times. Supported parallel joins wait for one arrival on each required incoming flow. The trace reads the native diagram without running its tasks or evaluating its stored conditions.}
\details{Supported boundaries are documented in the BPMN guide. The original diagram is unchanged.}
