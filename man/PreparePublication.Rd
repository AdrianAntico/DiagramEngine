\name{PreparePublication}
\alias{PreparePublication}
\alias{ExportCompositionSlides}
\alias{ChartSlideParams}
\alias{ChartSeries}
\alias{TableSlideParams}
\alias{TextSlideParams}
\title{Prepare a reader publication or editable analytical slides}
\usage{
PreparePublication(composition, directory, files = character(), evidence = NULL)
ExportCompositionSlides(composition, path, representations)
ChartSeries(name, values)
ChartSlideParams(id, categories, series, kind = "bar",
                 category_title = NULL, value_title = NULL)
TableSlideParams(id, columns, rows)
TextSlideParams(id, paragraphs, font_size = 15L, bold_first = FALSE)
}
\arguments{
\item{composition}{A native analytical composition.}
\item{directory}{Existing directory with the trusted owner artifacts.}
\item{files}{Additional relative paths for the publication allowlist.}
\item{evidence}{Optional named list mapping component IDs to evidence IDs.}
\item{path}{Destination PowerPoint path.}
\item{representations}{List containing one native representation per component.}
\item{name}{Series name.}
\item{values}{Finite numeric series values.}
\item{id}{Existing component ID.}
\item{categories}{Distinct category labels.}
\item{series}{List of chart series.}
\item{kind}{Use \code{"bar"} for clustered columns or \code{"line"} for a line chart.}
\item{category_title,value_title}{Optional axis titles.}
\item{columns,rows}{Table headers and rows of formatted display strings.}
\item{paragraphs}{Text paragraphs.}
\item{font_size}{Font size in points.}
\item{bold_first}{Whether to bold the first paragraph.}
}
\description{Create a reader handoff with an integrity manifest or write native
PowerPoint objects from explicitly supplied presentation values.}
\details{These operations use the installed Python bridge. For slide export,
install the Python slide extra. Keep owner artifacts and their native models
alongside the composition. Browser interactions are available in the reader.}
\value{A publication record, the slide path invisibly, or a representation record.}
