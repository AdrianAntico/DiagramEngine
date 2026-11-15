// Decode an installed PlotEngine archive. Numeric columns travel as binary64
// words so the bridge does not round decimal values or erase signed zero.
export const rChartSlides = String.raw`
args <- commandArgs(trailingOnly = TRUE)
work <- args[[1L]]
keys <- args[-1L]

column <- function(value) {
  if (is.factor(value)) value <- as.character(value)
  if (is.character(value) && !anyNA(value)) return(list(kind = "text", values = as.list(value)))
  if (!is.object(value) && is.numeric(value) && all(is.finite(value))) {
    raw <- writeBin(as.double(value), raw(), size = 8, endian = "big")
    hex <- paste0(format(raw), collapse = "")
    ends <- seq.int(16L, nchar(hex), by = 16L)
    return(list(kind = "binary64", values = as.list(substring(hex, ends - 15L, ends))))
  }
  stop("Editable chart slides require finite numeric columns and complete category labels.")
}

read_chart <- function(key) {
  chart <- PlotEngine::Open(file.path(work, paste0(key, ".rds")))
  if (inherits(chart, "vi_board")) stop("Editable slides require a single R PlotEngine view.")
  data <- chart$prepared$data
  option <- PlotEngine::PlotOption(chart)
  if (!is.data.frame(data) || !is.null(chart$prepared$tables) ||
      nrow(data) < 1L || nrow(data) > 100L || length(option$series) < 1L || length(option$series) > 12L ||
      !is.null(option$dataset) || !is.null(option$baseOption) || !is.null(option$options))
    stop("Editable R chart slides require one prepared table with up to 100 categories and 12 series.")
  field <- function(item, name) {
    value <- item$encode[[name]]
    if (!is.character(value) || length(value) != 1L || !value %in% names(data))
      stop("Editable R chart slides require explicit X and Y column encodings.")
    value
  }
  columns <- unique(unlist(lapply(option$series, function(item) c(field(item, "x"), field(item, "y")))))
  safe <- c("type", "name", "encode", "xAxisIndex", "yAxisIndex", "datasetId", "datasetIndex", "stack", "coordinateSystem")
  series <- lapply(option$series, function(item) {
    selected <- item[intersect(names(item), safe)]
    if (!is.null(item$data)) selected$data <- TRUE
    if (!is.null(item$areaStyle)) selected$areaStyle <- TRUE
    selected
  })
  axes <- option$xAxis
  if (!is.null(axes$type)) axes <- list(axes)
  axes <- lapply(axes, function(axis) {
    result <- list(type = axis$type)
    if (!is.null(axis$data)) result$data <- as.list(axis$data)
    result
  })
  list(option = list(xAxis = axes, series = series),
       columns = setNames(lapply(columns, function(name) column(data[[name]])), columns))
}

result <- setNames(lapply(keys, read_chart), keys)
jsonlite::write_json(result, file.path(work, "r-chart-slides.json"), auto_unbox = TRUE, null = "null")
`;
