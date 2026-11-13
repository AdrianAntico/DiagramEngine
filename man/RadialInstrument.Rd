\name{RadialInstrument}
\alias{RadialInstrument}
\title{Build editable radial sectors}
\usage{RadialInstrument(id, x, y, diameter = 360, segments = 24, rings = 3,
  gap = 2, start = 0, inner = 0.35, colors = c('#3D897F','#72BBA9','#ADDCC9'),
  border = '#427970', glow = 0, z_index = 0, node = 'node', timeout = 60)}
\arguments{
\item{id}{String identity prefix. The top face of an isometric block uses this identity directly.}
\item{x,y}{Origin in diagram coordinates.}
\item{diameter}{Outer diameter in diagram pixels.}
\item{segments}{Number of sectors per ring, from 1 to 96.}
\item{rings}{Number of concentric rings, from 1 to 16.}
\item{gap}{Angular space between sectors, in degrees.}
\item{start}{Clockwise rotation in degrees.}
\item{inner}{Proportion of the diameter left clear at the center.}
\item{colors}{Hex fill colors, recycled around each ring.}
\item{border}{Hex border color.}
\item{glow}{Outer glow radius in diagram pixels.}
\item{z_index}{Base layer order.}
\item{node}{Node.js executable.}
\item{timeout}{Maximum seconds for the shared kernel.}
}
\value{A list of ordinary nodes and edges for use with Diagram.}
