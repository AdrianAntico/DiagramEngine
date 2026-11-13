\name{NodeStyleParams}
\alias{NodeStyleParams}
\title{NodeStyleParams diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{NodeStyleParams(fill = NULL, color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 14, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE, radius = 12, fill_end = NULL, fill_middle = NULL, fill_middle_position = 0.5, fill_angle = 90, fill_opacity = 1, fill_end_opacity = 1, glow_color = NULL, glow_radius = 0,
  fill_kind = "linear", fill_stops = list()) }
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
\item{fill_end}{Optional hex color at the end of a linear gradient.}
\item{fill_middle}{Optional intermediate gradient color. Requires an end color to appear.}
\item{fill_middle_position}{Position of the intermediate stop between 0.01 and 0.99.}
\item{fill_angle}{Gradient angle in degrees. Zero runs left to right.}
\item{fill_opacity}{Solid fill opacity or opacity of the first gradient stop.}
\item{fill_end_opacity}{Opacity of the last gradient stop.}
\item{glow_color}{Optional hex color of the outer glow.}
\item{fill_kind}{Linear or radial gradient geometry.}
\item{fill_stops}{Two to twelve ordered lists of position, hex color and opacity. Positions must start at zero and end at one.}
\item{glow_radius}{Glow radius in diagram pixels, from 0 to 28. Zero disables the glow.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}
