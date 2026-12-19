# Parse only. Do not evaluate example code or require installed packages.
args <- commandArgs(TRUE)
engine <- args[[2]]
limits <- switch(engine,
  DiagramEngine = c(Scene3D=0, Node=2, Edge=4),
  TextEngine = c(Metric=0, Reference=0, Disclosure=0, Citation=0,
                 Footnote=0, Image=0, Link=0, Code=0), numeric())
op <- function(x) {
  if (is.symbol(x)) return(as.character(x))
  if (is.call(x) && as.character(x[[1]])[1] %in% c("::", "$")) return(as.character(x[[3]]))
  ""
}
direct <- function(value, key) {
  if (is.null(value)) return(TRUE)
  if (!is.call(value)) return(FALSE)
  what <- op(value[[1]])
  if (what == "do.call") {
    ctor <- op(value[[2]])
    return(ctor == key || (engine == "PlotEngine" && ctor == "ComponentsParams" &&
      (is.symbol(value[[3]]) || key %in% all.names(value[[3]]))))
  }
  if (what == "if") return(all(vapply(as.list(value)[-(1:2)], direct, logical(1), key)))
  if (what == "ComponentsParams" && engine == "PlotEngine")
    return(length(value) > 1 && all(vapply(as.list(value)[-1], direct, logical(1), key)))
  what == key
}
walk <- function(x) {
  if (!is.call(x) && !is.pairlist(x)) return()
  what <- if (is.call(x)) op(x[[1]]) else ""
  fields <- as.list(x)
  if (is.call(x)) fields <- fields[-1]
  keys <- names(fields)
  if (is.null(keys)) keys <- rep("", length(fields))
  limit <- if (what %in% names(limits)) limits[[what]] else Inf
  if (endsWith(what, "Params") && what != "ComponentsParams") limit <- 0
  if (is.finite(limit)) {
    omitted <- vapply(fields, function(f) identical(f, quote(expr=)) ||
                      identical(f, quote(...)), logical(1))
    if (sum(keys == "" & !omitted) > limit) fail(paste("name the arguments to", what))
  }
  for (i in seq_along(fields)) {
    key <- keys[i]
    if (is.call(x) && ((grepl("^[A-Z]", what) && endsWith(key, "_params")) ||
        (endsWith(key, "Params") && !grepl("^[A-Z][a-zA-Z0-9]*Params$", key))))
      fail(paste("use a PascalCase Params name instead of", key))
    if (is.call(x) && endsWith(key, "Params") && !direct(fields[[i]], key))
      fail(sprintf("use %s = %s(...) directly", key, key))
    walk(fields[[i]])
  }
}
bad <- FALSE
fail <- function(msg) {
  cat(sprintf("%s:%d: %s\n", header[1], line, msg))
  bad <<- TRUE
}
controls <- c(
  "Chart(TitleParams=heading('Title'))" = FALSE,
  "Table(InteractionParams=quiet)" = FALSE,
  "Table(interaction_params=quiet)" = FALSE,
  "rk_items(dist_params=data)" = TRUE,
  "Chart(GridParams=TitleParams(text='x'))" = FALSE,
  "Chart(GridParams=list(top=20))" = FALSE,
  "Chart(TitleParams=TitleParams('x'))" = FALSE,
  "Chart(DisplayParams=DisplayParams(breakpoints=DisplayBreakpointParams(700, layout)))" = FALSE,
  "Chart(data, TitleParams=PlotEngine::TitleParams(text='x'))" = TRUE,
  "Table(data, InteractionParams=InteractionParams(search=FALSE))" = TRUE
)
if (engine == "TextEngine") controls <- c(controls,
  "Metric('Rate','42')" = FALSE, "Metric(label='Rate',value='42')" = TRUE)
if (engine == "DiagramEngine") controls <- c(controls,
  "Node('id','label', NodeParams(x=1))" = FALSE,
  "Node('id','label', NodeParams=NodeParams(x=1))" = TRUE)
header <- "R regression control"
line <- 1L
for (code in names(controls)) {
  invisible(capture.output(walk(parse(text=code)[[1]])))
  if (bad == controls[[code]]) stop("R regression control failed: ", code)
  bad <- FALSE
}
input <- file(args[[1]], "rb")
repeat {
  raw <- readLines(input, n=1)
  if (!length(raw)) break
  header <- strsplit(raw, "\t", fixed=TRUE)[[1]]
  line <- as.integer(header[2])
  code <- readLines(input, n=as.integer(header[3]), encoding="UTF-8")
  expr <- tryCatch(parse(text=code, keep.source=TRUE), error=function(e) fail(conditionMessage(e)))
  for (i in seq_along(expr)) {
    line <- as.integer(header[2]) + attr(expr,"srcref")[[i]][1] - 1L
    walk(expr[[i]])
  }
}
close(input)
if (bad) quit(status=1)
