export const plotRDriver = String.raw`
args <- commandArgs(trailingOnly = TRUE)
dir <- args[[1]]
path <- function(name) file.path(dir, name)
archive <- path("component.rds")
process <- function(action, chart) {
  title_edit <- NULL
  if (action == "build") {
    env <- new.env()
    source(path("component.R"), local = env, encoding = "UTF-8", keep.source = TRUE)
    if (!exists("component", envir = env, inherits = FALSE)) stop("Assign the PlotEngine chart to component.")
    PlotEngine::Save(env$component, archive, overwrite = TRUE)
  }
  if (is.null(chart) || action == "build") chart <- PlotEngine::Open(archive)
  if (action == "edit") {
    request <- jsonlite::read_json(path("edit.json"), simplifyVector = FALSE)
    field <- request$title_field
    wanted <- if (!is.null(field) && !inherits(chart, "vi_board")) PlotEngine::PlotOption(chart) else NULL
    previous <- if (!is.null(wanted)) wanted$title[[field]] else NULL
    if (!is.character(previous) || length(previous) != 1L || identical(previous, request$value)) {
      wanted <- NULL
    } else wanted$title[[field]] <- request$value
    supplied <- if (isTRUE(request$vector)) unlist(request$value, use.names = FALSE) else request$value
    value <- setNames(list(supplied), tail(request$path, 1L))
    groups <- rev(head(unlist(request$path), -1L))
    for (name in groups) {
      if (identical(name, tail(groups, 1L))) value <- c(request$selector, value)
      value <- setNames(list(do.call(getExportedValue("PlotEngine", name), value)), name)
    }
    selector <- if (is.null(request$view)) list() else list(view = request$view)
    chart <- do.call(PlotEngine::Update, c(list(chart), selector, value))
    PlotEngine::Save(chart, archive, overwrite = TRUE)
    if (!is.null(wanted) && identical(wanted, PlotEngine::PlotOption(PlotEngine::Open(archive)), num.eq = FALSE))
      title_edit <- list(field = field, previous = previous, value = request$value)
  }
  if (action == "export") {
    chart <- PlotEngine::Open(archive)
    PlotEngine::Export(chart, path("component.html"))
  }
  # Inspect presentation only. Data stays in the owner archive and export.
  option <- PlotEngine::PlotOption(chart)
  keys <- c("title", "legend", "xAxis", "yAxis", "xAxis3D", "yAxis3D", "zAxis3D", "angleAxis",
            "radiusAxis", "singleAxis", "parallelAxis", "series")
  presentation <- function(x, depth = 0L) {
    if (depth > 5L || inherits(x, "JS_EVAL") || is.function(x)) return(NULL)
    if (is.list(x)) {
      skip <- if (is.null(names(x))) rep(FALSE, length(x)) else names(x) %in%
        c("data", "dimensions", "encode", "dataset", "links", "nodes", "edges", "source")
      x <- x[!skip]
      return(lapply(x, presentation, depth = depth + 1L))
    }
    if (is.atomic(x) && length(x) <= 40L) x else NULL
  }
  package <- asNamespace("PlotEngine")
  groups <- grep("Params$", getNamespaceExports("PlotEngine"), value = TRUE)
  signatures <- setNames(lapply(groups, function(name) as.list(names(formals(get(name, package))))), groups)
  select <- function(view) presentation(view[intersect(keys, names(view))])
  is_board <- inherits(chart, "vi_board")
  details <- if (is_board) lapply(option, select) else select(option)
  view_ids <- if (is_board) as.list(chart$partition_labels) else NULL
  jsonlite::write_json(list(option = details, signatures = signatures, view_ids = view_ids, title_edit = title_edit),
    path("r-snapshot.json"), auto_unbox = TRUE, digits = NA, null = "null")
  chart
}

stdin <- file("stdin", open = "r")
chart <- NULL
repeat {
  action <- readLines(stdin, n = 1L, warn = FALSE)
  if (!length(action) || action == "close") break
  chart <- tryCatch(process(action, chart), error = function(error) {
    writeLines(conditionMessage(error), path("r-error.txt"), useBytes = TRUE)
    NULL
  })
  cat(args[[2]], "\n", sep = "")
  flush(stdout())
}
`;
