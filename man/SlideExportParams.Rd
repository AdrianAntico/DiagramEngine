\name{SlideExportParams}
\alias{SlideExportParams}
\title{SlideExportParams slide options}
\description{Options for one component on a slide. DiagramEngine ignores values and says so in the manifest. Unknown fields are refused.}
\usage{SlideExportParams(fallback = "picture", picture = NULL, title = FALSE, caption = FALSE, alt_text = NULL, values = "display", sidecar = TRUE)}
\arguments{
\item{fallback}{picture or refuse, used when a part has no faithful native mapping.}
\item{picture}{PNG path from DiagramEngine's own renderer. Required when fallback is picture and a part cannot be mapped.}
\item{title}{Draw the diagram title inside the frame.}
\item{caption}{Diagrams have no caption separate from the title. TRUE is recorded as not represented.}
\item{alt_text}{Accessible description for the component group. NULL uses the diagram title.}
\item{values}{Accepted for parity and ignored. DiagramEngine has no chart or table values.}
\item{sidecar}{Embed the native document as a custom XML part.}
}
\value{A SlideExportParams record.}
