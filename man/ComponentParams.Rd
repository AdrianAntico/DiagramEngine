\name{ComponentParams}
\alias{ComponentParams}
\alias{SelectionBinding}
\alias{CompositionParams}
\alias{Composition}
\alias{UpdateComponent}
\title{Compose a diagram with analytical components}
\usage{
ComponentParams(id, node, kind, source, title, height = 300L,
                table_id = "te-grid", key_column = NULL, series = 0L,
                filter_on_selection = FALSE)
SelectionBinding(key, node)
CompositionParams(min_width = 980L, initial_selection = NULL)
Composition(diagram, components, bindings = list(), CompositionParams = NULL)
UpdateComponent(composition, id, source = NULL, title = NULL, height = NULL)
}
\arguments{
\item{id}{Stable string component identifier.}
\item{node}{Typed diagram node identifier.}
\item{kind}{One of \code{"plot"}, \code{"table"}, or \code{"text"}.}
\item{source}{Relative path to trusted HTML produced by the component's owner.}
\item{title}{Panel heading and accessible iframe name.}
\item{height}{Panel height in pixels when stacked.}
\item{table_id}{TableEngine grid ID in the exported page.}
\item{key_column}{Optional TableEngine text column used for selection.}
\item{filter_on_selection}{Opt in to filtering the table by the linked key. The host reserves that column filter while a linked item is selected.}
\item{series}{Zero-based PlotEngine series index.}
\item{key}{Explicit selection key in the supplied component data.}
\item{min_width}{Minimum composition width in pixels for anchored placement.}
\item{initial_selection}{Optional declared key selected at mount.}
\item{diagram}{A single DiagramEngine diagram.}
\item{components}{List of component records.}
\item{bindings}{List of selection bindings.}
\item{CompositionParams}{Optional composition settings.}
\item{composition}{A composition returned by \code{Composition} or \code{Open}.}
}
\value{A component, binding, settings record, or native composition, as appropriate.}
\description{Place owner-rendered PlotEngine, TableEngine and TextEngine HTML against
named diagram nodes. The host coordinates selection without modifying analytical values.}
\details{Save and Open persist a data-only manifest. Export supports JSON and HTML.
Serve the generated HTML and the original owner-produced artifacts from one trusted HTTP origin.
See the repository composition guide for the supported browser and export contract.}
