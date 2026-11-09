\name{NodeStyleParams}
\alias{NodeStyleParams}
\title{NodeStyleParams diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{NodeStyleParams(fill = NULL, color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 14, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE, radius = 12) }
\arguments{
\item{fill}{Typed fill value. See docs/API.md and schema.json for choices and bounds.}
\item{color}{Typed color value. See docs/API.md and schema.json for choices and bounds.}
\item{border_color}{Typed border color value. See docs/API.md and schema.json for choices and bounds.}
\item{border_width}{Typed border width value. See docs/API.md and schema.json for choices and bounds.}
\item{border_style}{Typed border style value. See docs/API.md and schema.json for choices and bounds.}
\item{font_size}{Typed font size value. See docs/API.md and schema.json for choices and bounds.}
\item{font_family}{Typed font family value. See docs/API.md and schema.json for choices and bounds.}
\item{font_weight}{Typed font weight value. See docs/API.md and schema.json for choices and bounds.}
\item{opacity}{Typed opacity value. See docs/API.md and schema.json for choices and bounds.}
\item{shadow}{Typed shadow value. See docs/API.md and schema.json for choices and bounds.}
\item{radius}{Typed radius value. See docs/API.md and schema.json for choices and bounds.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}

