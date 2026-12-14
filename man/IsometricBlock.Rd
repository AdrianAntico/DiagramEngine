\name{IsometricBlock}
\alias{IsometricBlock}
\title{Build editable isometric equipment}
\description{Create a block from separately editable faces in diagram coordinates.}
\usage{IsometricBlock(id, x, y, width = 180, depth = 84, height = 64,
  label = '', top = '#416997', left = '#234469', right = '#172F52',
  border = '#7ACDFF', glow = 6, z_index = 0, slots = 0, detail = 'plain', tiers = 1, bevel = 0, grouped = FALSE, node = 'node', timeout = 60)}
\arguments{
\item{id}{String identity prefix. The top face of an isometric block uses this identity directly.}
\item{x,y}{Origin in diagram coordinates.}
\item{width}{Projected horizontal extent.}
\item{depth}{Projected vertical extent of the top face.}
\item{height}{Vertical extrusion in diagram pixels.}
\item{label}{Literal label on the top face.}
\item{top,left,right}{Hex face colors.}
\item{border}{Hex border color.}
\item{glow}{Top-face outer glow radius.}
\item{tiers}{Number of stacked face divisions, from 1 to 8.}
\item{bevel}{Maximum thickness of each illuminated seam, in diagram pixels.}
\item{grouped}{Create a native assembly parent while retaining independently editable faces.}
\item{detail}{Use equipment to add projected bezels, indicator marks, side vents, and lid lines.}
\item{slots}{Number of editable marks on the left face, from 0 to 12.}
\item{z_index}{Base layer order.}
\item{node}{Node.js executable.}
\item{timeout}{Maximum seconds for the shared kernel.}
}
\value{A list of ordinary nodes and edges for use with Diagram.}
