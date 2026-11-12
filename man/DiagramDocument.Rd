\name{DiagramDocument}
\alias{DiagramDocument}
\title{Create a multi-page diagram document}
\usage{DiagramDocument(pages, title = "Untitled document")}
\arguments{
\item{pages}{An ordered list of native diagrams with distinct typed identities.}
\item{title}{Nonblank document title.}
}
\description{Builds an ordered diagram document. Each page retains its own native diagram, theme, and viewport.}
\details{Save, Open, Code, Render and HTML Export accept the complete document.
Use the document toolbar to manage pages and print them together. The editor's Undo and Redo apply to the active page. Changing pages resets the editor history. The page toolbar has separate Undo and Redo controls for page actions.
PowerPoint export creates one editable widescreen slide per page using the optional Python slides extra. Export interchange formats from individual pages.}
\value{A native DiagramEngineDocument list.}
