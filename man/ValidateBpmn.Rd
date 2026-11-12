\name{ValidateBpmn}
\alias{ValidateBpmn}
\title{Validate supported BPMN process structure}
\usage{ValidateBpmn(document, node = "node", timeout = 60)}
\arguments{
\item{document}{Native DiagramEngine process.}
\item{node}{Node.js 18 or later executable.}
\item{timeout}{Maximum host operation time in seconds.}
}
\description{Check supported BPMN node roles, directed sequence flows, start and end reachability, exclusive and parallel gateway relationships and default or conditional flows. Validation does not edit, arrange or execute the process.}
\value{A structural validation summary with pool, lane, flow node and sequence flow counts. Unsupported or invalid structure raises a diagnostic.}
