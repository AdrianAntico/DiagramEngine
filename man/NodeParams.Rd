\name{NodeParams}
\alias{NodeParams}
\title{NodeParams diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{NodeParams(x = NULL, y = NULL, width = 180, height = 90, shape = "roundrect", parent = NULL, z_index = 0, vertices = list(), sector_start = 0, sector_sweep = 90, sector_inner = 0.7,
  path = "", clip_path = "") }
\arguments{
\item{x}{Typed x value. See docs/API.md and schema.json for choices and bounds.}
\item{y}{Typed y value. See docs/API.md and schema.json for choices and bounds.}
\item{width}{Typed width value. See docs/API.md and schema.json for choices and bounds.}
\item{height}{Typed height value. See docs/API.md and schema.json for choices and bounds.}
\item{shape}{Typed shape value. See docs/API.md and schema.json for choices and bounds.}
\item{parent}{Typed parent value. See docs/API.md and schema.json for choices and bounds.}
\item{vertices}{For polygon shapes, an ordered list of 3 to 64 x/y pairs in the unit square. Other shapes use an empty list.}
\item{sector_start}{Start in degrees clockwise from the right edge of the node box.}
\item{sector_sweep}{Clockwise sweep from 0.01 to 360 degrees.}
\item{sector_inner}{Inner radius relative to the outer radius. Use zero for a filled wedge.}
\item{path}{Unit-box absolute M, L, C and Z commands for a vector path shape. Use opposite winding to cut a hole.}
\item{clip_path}{Optional unit-box path that clips node surface paint in HTML, SVG and PDF.}
\item{z_index}{Typed z index value. See docs/API.md and schema.json for choices and bounds.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}
