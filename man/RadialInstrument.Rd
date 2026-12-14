\name{RadialInstrument}
\alias{RadialInstrument}
\alias{PolarScaleParams}
\alias{PolarReadingParams}
\alias{PolarPlacement}
\title{Build editable radial instruments}
\description{Construct a radial display as editable diagram elements.}
\usage{RadialInstrument(id, x, y, diameter = 360, segments = 24, rings = 3,
  gap = 2, start = 0, inner = 0.35, colors = c('#3D897F','#72BBA9','#ADDCC9'),
  border = '#427970', glow = 0, z_index = 0, node = 'node', timeout = 60,
  scales = list(), readings = list(), placements = list())
PolarScaleParams(id, radius, start = 0, sweep = 360, divisions = 60,
  major_every = 5, tick_length = 0.04, color = "#A2D9C9",
  labels = character(), label_radius = 0.87, font_size = 10, arc = TRUE, arc_caption = "")
PolarReadingParams(id, value, radius, thickness = 0.04, start = -120,
  sweep = 240, domain = c(0, 1), color = "#75DBC1", caption = "")
PolarPlacement(node, radius, angle, tangent = FALSE)
}
\arguments{
\item{id}{String identity prefix. Polar placements retain the supplied node IDs.}
\item{x,y}{Origin in diagram coordinates.}
\item{diameter}{Outer diameter in diagram pixels.}
\item{segments}{Number of sectors per ring, from 1 to 96.}
\item{rings}{Number of concentric rings, from 0 to 16. Use zero for scales and readouts without generated sectors.}
\item{gap}{Angular space between sectors, in degrees.}
\item{start}{Clockwise rotation in degrees.}
\item{inner}{Proportion of the diameter left clear at the center.}
\item{colors}{Hex fill colors, recycled around each ring.}
\item{border}{Hex border color.}
\item{glow}{Outer glow radius in diagram pixels.}
\item{z_index}{Base layer order.}
\item{node}{Node.js executable for RadialInstrument, or a standalone native Node for PolarPlacement.}
\item{scales,readings,placements}{Lists of typed PolarScaleParams, PolarReadingParams, or PolarPlacement records.}
\item{radius,label_radius,thickness,tick_length}{Distances measured as fractions of the instrument's outer radius.}
\item{sweep,angle}{Clockwise degrees, with zero to the right.}
\item{divisions,major_every}{Tick count and major tick interval. Partial scales include both endpoints.}
\item{arc_caption}{Optional editable glyph sequence placed along the arc.}
\item{labels,font_size,color,arc}{Supplied major labels, their font size, paint, and whether to draw the continuous arc.}
\item{value,domain,caption}{Exact supplied reading, finite increasing domain, and optional caption. Sweep encodes the reading's fraction within that domain.}
\item{tangent}{Rotate the native text along the local tangent, keeping it upright.}
\item{timeout}{Maximum seconds for the shared kernel.}
}
\value{A list of ordinary nodes and edges for use with Diagram.}
