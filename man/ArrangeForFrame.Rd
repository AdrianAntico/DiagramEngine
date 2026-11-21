\name{ArrangeForFrame}
\alias{ArrangeForFrame}
\title{Arrange a native diagram for a viewing frame}
\description{Create a detached proposal using the same composition solver as the Studio slide preview.}
\usage{ArrangeForFrame(document, width = 1080, height = 608, reflow = FALSE,
  minimum_font_size = 0, node = "node", timeout = 60)}
\arguments{
\item{document}{A native Diagram value.}
\item{width, height}{Viewing-frame dimensions in pixels, each from 160 to 4000.}
\item{reflow}{Allow the proposal to move group contents, size shapes for labels and rebuild eligible routes.}
\item{minimum_font_size}{A minimum native label size from 6 to 100 pixels with reflow. Zero keeps authored text sizes.}
\item{node}{Node.js executable.}
\item{timeout}{Positive timeout in seconds.}
}
\details{The frame guides layout selection. Export dimensions are selected in
the export API. Default packing keeps the geometry of protected sections
together. A font floor can size plain rectangular cards to fit their labels.
For eligible flat diagrams made of disconnected components, the solver can
arrange those components separately and keep the captioned routes together.
It compares fitted type and connector clarity before choosing that layout. Supports 2 to 75 shapes
and up to 150 orthogonal connections. Automatic orthogonal self-loops require
explicit reflow.}
\value{A detached native Diagram with the same identities and declared relationships.}
