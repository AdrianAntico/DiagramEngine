\name{SignalBundle}
\alias{SignalBundle}
\title{Build editable signal routes}
\description{Create parallel connections between two nodes along a supplied route.}
\usage{SignalBundle(id, source, target, waypoints, colors = c('#50DEFF','#B587FF'),
  spacing = 6, width = 2, glow = 7, z_index = 0, node = 'node', timeout = 60)}
\arguments{
\item{id}{String identity prefix. The top face of an isometric block uses this identity directly.}
\item{source,target}{Typed IDs of existing endpoint nodes.}
\item{waypoints}{Ordered list of two to 64 authored diagram-coordinate pairs.}
\item{colors}{Hex connector colors.}
\item{spacing}{Normal offset between neighboring routes in diagram pixels.}
\item{width}{Connector width in diagram pixels.}
\item{glow}{Connector glow radius in diagram pixels.}
\item{z_index}{Base layer order.}
\item{node}{Node.js executable.}
\item{timeout}{Maximum seconds for the shared kernel.}
}
\value{A list of ordinary nodes and edges for use with Diagram.}
