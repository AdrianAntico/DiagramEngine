\name{Template}
\alias{Template}
\title{Create an editable workflow from a template}
\usage{Template(name, title = NULL, ThemeParams = NULL, id = NULL, node = "node", timeout = 60)}
\arguments{
\item{name}{One of approval, pipeline, experiment, incident, onboarding, organization, eligibility, service, cloud, release, dependencies, handoff, purchase-approval, parallel-review, causal-hypothesis, order-erd, release-uml or strategy-map.}
\item{title}{An optional diagram title.}
\item{ThemeParams}{Optional named theme configuration.}
\item{id}{Optional typed diagram identity.}
\item{node}{Node.js 18 or later executable.}
\item{timeout}{Positive operation timeout in seconds.}
}
\description{Create a detached diagram with standard shapes, labels, positions and declared relationships. Use the same editing and export operations as for any native diagram.}
\value{A native diagram.}
