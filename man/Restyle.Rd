\name{Restyle}
\alias{Restyle}
\alias{DesignParams}
\title{Apply a reusable visual design to native diagrams}
\usage{
DesignParams(theme = NULL, node_style = NULL, group_style = NULL,
             note_style = NULL, technical_style = NULL,
             edge_style = NULL, section_style = NULL, reference_style = NULL)

Restyle(document, design, preserve_nodes = list(), preserve_edges = list(),
        preserve_original = TRUE)
}
\arguments{
\item{document}{A native diagram, a multi-page diagram document, or its saved path.}
\item{design}{A value from \code{DesignParams()}.}
\item{theme}{An optional \code{ThemeParams()} record.}
\item{node_style}{An optional \code{NodeStyleParams()} record for plain nodes other than groups and notes.}
\item{group_style}{An optional \code{NodeStyleParams()} record for group nodes.}
\item{note_style}{An optional \code{NodeStyleParams()} record for note nodes.}
\item{technical_style}{An optional \code{NodeStyleParams()} record for nodes with declared technical or BPMN content.}
\item{edge_style}{An optional \code{EdgeStyleParams()} record for connectors.}
\item{section_style, reference_style}{Optional native styles for publication section and reference cards.}
\item{preserve_original}{Keep an indexed multi-scale publication's original appendix exact.}
\item{preserve_nodes, preserve_edges}{Distinct existing identities whose stored style records are protected. Use a list for mixed string and numeric identities. Protection is page-local.}
}
\description{Apply named theme and role-style records in one detached native result.}
\details{A supplied role replaces that role's complete style record. Omitted roles keep their existing records and may inherit a changed theme. Preserving an identity keeps its stored style record, whose inherited presentation follows the applied theme. Geometry, labels, typed connectivity, semantic content and supplied metadata are preserved. Apply a system to a whole multi-page document, or restyle individual pages for page-local protection.}
\value{A design configuration or detached editable native diagram or document.}
