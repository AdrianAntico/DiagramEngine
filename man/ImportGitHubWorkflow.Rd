\name{ImportGitHubWorkflow}
\alias{ImportGitHubWorkflow}
\title{Diagram local GitHub Actions workflow declarations}
\usage{
ImportGitHubWorkflow(path, jobs = NULL, id = NULL, title = NULL)
}
\arguments{
  \item{path}{Path to a prepared local YAML workflow.}
  \item{jobs}{Optional character vector of exact job identities. Each selection
  includes its transitive declared prerequisites.}
  \item{id}{Optional native diagram identity. The default uses the workflow filename.}
  \item{title}{Optional title. The default uses the declared workflow name or filename.}
}
\description{
Use the installed DiagramEngine Python adapter to map declared job prerequisites
and literal job-level reusable workflow calls to native editable relationships.
}
\details{
Set \env{DIAGRAMENGINE_PYTHON} if necessary and install Python
\code{diagramengine[workflows]}. The importer reads the supplied YAML as data,
leaves referenced workflows opaque, and records the input SHA-256 in the native
document. Workflow steps, trigger filters, input values and secrets remain
outside the native projection.
}
\value{A native DiagramEngine diagram ready for editing, saving and export.}
