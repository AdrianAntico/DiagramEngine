\name{ValidateAppearance}
\alias{ValidateAppearance}
\title{Validate native two-dimensional appearance records}
\description{Checks complete theme and style replacements using the native schema. Use this for a style-only preview derived from an inspected diagram. Use Open for a new or structurally changed document.}
\usage{ValidateAppearance(ThemeParams, node_styles = list(), edge_styles = list())}
\arguments{
\item{ThemeParams}{A theme configuration or its complete native record.}
\item{node_styles}{List of node style configurations or complete native records.}
\item{edge_styles}{List of edge style configurations or complete native records.}
}
\value{Invisible TRUE on success. Invalid configurations raise an error.}
