\name{EdgeStyleParams}
\alias{EdgeStyleParams}
\title{EdgeStyleParams diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{EdgeStyleParams(color = NULL, width = 2, dash = "solid", font_size = 12, font_family = NULL, opacity = 1, glow_color = NULL, glow_radius = 0, halo_color = NULL, halo_radius = 0, stroke_end = NULL, label_color = NULL) }
\arguments{
\item{color}{Typed color value. See docs/API.md and schema.json for choices and bounds.}
\item{width}{Typed width value. See docs/API.md and schema.json for choices and bounds.}
\item{dash}{Typed dash value. See docs/API.md and schema.json for choices and bounds.}
\item{font_size}{Typed font size value. See docs/API.md and schema.json for choices and bounds.}
\item{font_family}{Typed font family value. See docs/API.md and schema.json for choices and bounds.}
\item{opacity}{Typed opacity value. See docs/API.md and schema.json for choices and bounds.}
\item{glow_color}{Optional hex color of the outer glow.}
\item{glow_radius}{Glow radius in diagram pixels, from 0 to 28. Zero disables the glow.}
\item{halo_color}{Broad halo hex color.}
\item{halo_radius}{Broad halo diameter in diagram pixels.}
\item{stroke_end}{Optional terminal color for the gradient stroke.}
\item{label_color}{Optional caption text color. Leaves the connector stroke and arrowheads unchanged.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}
