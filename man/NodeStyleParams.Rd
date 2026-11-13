\name{NodeStyleParams}
\alias{NodeStyleParams}
\title{NodeStyleParams diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{NodeStyleParams(fill = NULL, color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 14, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE, radius = 12, fill_end = NULL, fill_middle = NULL, fill_middle_position = 0.5, fill_angle = 90, fill_opacity = 1, fill_end_opacity = 1, glow_color = NULL, glow_radius = 0, fill_kind = "linear", fill_stops = list(), pattern_path = "", pattern_size = 12, pattern_color = NULL, pattern_opacity = 0.35, mask_path = "", halo_color = NULL, halo_radius = 0, shadow_x = 0, shadow_y = 0, shadow_radius = 0, shadow_color = NULL, stroke_end = NULL, label_angle = 0) }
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
\item{halo_color}{Broad halo hex color.}
\item{halo_radius}{Broad halo diameter in diagram pixels.}
\item{label_angle}{Clockwise degrees for plain labels on ordinary shapes. Group headings, images, and technical compartments keep their standard layout.}
\item{stroke_end}{Optional terminal color for the gradient stroke.}
\item{pattern_path}{A normalized M/L/C/Z motif repeated as a stroke.}
\item{pattern_size}{Pattern tile size in diagram pixels.}
\item{pattern_color}{Pattern stroke color.}
\item{pattern_opacity}{Opacity of the repeated markings.}
\item{mask_path}{Normalized vector aperture for surface paint.}
\item{shadow_x}{Horizontal shadow offset in diagram pixels.}
\item{shadow_y}{Vertical shadow offset in diagram pixels.}
\item{shadow_radius}{Directional shadow diameter in diagram pixels.}
\item{shadow_color}{Directional shadow hex color.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}
