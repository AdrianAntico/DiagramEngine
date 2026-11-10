\name{NodeContentParams}
\alias{NodeContentParams}
\title{NodeContentParams diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{NodeContentParams(kind = "plain", details = "", footer = "", stereotype = "") }
\arguments{
\item{kind}{Node or edge namespace.}
\item{details}{Typed details value. See docs/API.md and schema.json for choices and bounds.}
\item{footer}{Typed footer value. See docs/API.md and schema.json for choices and bounds.}
\item{stereotype}{Typed stereotype value. See docs/API.md and schema.json for choices and bounds.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}
