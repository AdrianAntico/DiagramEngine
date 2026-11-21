\name{ImportKubernetes}
\alias{ImportKubernetes}
\title{Diagram local Kubernetes resource declarations}
\usage{
ImportKubernetes(path, namespaces = NULL, id = "kubernetes-manifests", title = NULL)
}
\arguments{
  \item{path}{Path to a prepared local YAML or JSON manifest.}
  \item{namespaces}{Optional character vector of exact declared namespaces.}
  \item{id}{Native diagram identity.}
  \item{title}{Optional title.}
}
\description{
Use the installed DiagramEngine Python adapter to extract supported resource
declarations, Kubernetes Service selector matches and literal same-namespace
references. The resulting diagram is native and editable.
}
\details{
Set \env{DIAGRAMENGINE_PYTHON} when the required Python installation is not
on PATH. YAML uses the optional \code{kubernetes} extra. The importer makes
no cluster calls and does not retain Secret payloads. Runtime traffic, rendered
Helm templates, external backends and arbitrary resource kinds are outside its
scope. See the diagram metadata for observations about unsupported or absent
references.
}
\value{A native DiagramEngine diagram ready for editing, saving and export.}
