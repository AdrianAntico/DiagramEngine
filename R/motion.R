.de_motion_names <- c("MotionKeyframe", "MotionVariable", "MotionSignal", "MotionEvent", "MotionExpression",
                      "MotionTrack", "MotionTimeline", "WithMotion", "EvaluateMotion", "SampleMotionSignal",
                      "ExportMotion", "SliderCrank", "CamLift")

MotionKeyframe <- function(time, value) list(time = time, value = value)

MotionVariable <- function(name, value, minimum, maximum, label = "", unit = "") {
  list(name = name, value = value, minimum = minimum, maximum = maximum, label = label, unit = unit)
}

MotionSignal <- function(name, keyframes, interpolation = "linear") {
  list(name = name, keyframes = unname(keyframes), interpolation = interpolation)
}

MotionEvent <- function(name, time, label = "") list(name = name, time = time, label = label)

MotionExpression <- function(operation, ...) {
  unname(c(list(operation), list(...)))
}

SliderCrank <- function(angle, crank_radius, rod_length, component = "piston_displacement") {
  MotionExpression("slider-crank", component, angle, crank_radius, rod_length)
}

CamLift <- function(angle, opening, duration, peak, period = 2 * pi) {
  MotionExpression("cam-lift", angle, opening, duration, peak, period)
}

MotionTrack <- function(kind, target, property, keyframes = list(), expression = NULL,
                        interpolation = "linear", prefix = "", suffix = "", decimals = 0L) {
  list(kind = kind, target = target, property = property, keyframes = unname(keyframes),
       expression = expression, interpolation = interpolation, prefix = prefix, suffix = suffix, decimals = decimals)
}

MotionTimeline <- function(duration, tracks = list(), parameters = list(), signals = list(), events = list(),
                           fps = 60L, rate = 1, loop = FALSE) {
  structure(list(version = 1L, duration = duration, tracks = unname(tracks), parameters = unname(parameters),
                 signals = unname(signals), events = unname(events), fps = fps, rate = rate, loop = loop),
            class = "diagramengine_motion_timeline")
}

WithMotion <- function(document, MotionTimeline, node = "node", timeout = 60) {
  diagram <- Open(document)
  if (!identical(diagram$format, "DiagramEngine")) .de_fail("Attach motion to an individual native diagram page")
  if (!is.null(MotionTimeline) && !inherits(MotionTimeline, "diagramengine_motion_timeline"))
    .de_fail("Use the named MotionTimeline constructor")
  Open(.de_kernel(list(operation = "withMotion", document = diagram, timeline = unclass(MotionTimeline)), node, timeout))
}

EvaluateMotion <- function(document, time, parameters = NULL, signals = NULL, node = "node", timeout = 60) {
  diagram <- Open(document)
  if (!identical(diagram$format, "DiagramEngine")) .de_fail("Sample motion on an individual native diagram page")
  if (is.null(parameters)) parameters <- structure(list(), names = character())
  if (is.null(signals)) signals <- structure(list(), names = character())
  .de_kernel(list(operation = "evaluateMotion", document = diagram, time = time, parameters = parameters,
                  signals = signals), node, timeout)
}

SampleMotionSignal <- function(name, times, fun, interpolation = "linear") {
  if (!is.function(fun)) .de_fail("SampleMotionSignal requires a function")
  if (length(times) < 1L || length(times) > 4096L) .de_fail("SampleMotionSignal accepts one to 4096 timestamps")
  MotionSignal(name, lapply(times, function(time) MotionKeyframe(time, fun(time))), interpolation)
}

ExportMotion <- function(document, path, format = NULL, start = 0, stop = NULL, fps = NULL,
                         width = 1280L, height = 720L, parameters = NULL, signals = NULL,
                         channel = NULL, ffmpeg = NULL, timeout = 60) {
  if (!is.numeric(timeout) || length(timeout) != 1L || !is.finite(timeout) || timeout <= 0 || timeout > 120)
    .de_fail("Motion export timeout must be positive and at most 120 seconds")
  python <- Sys.getenv("DIAGRAMENGINE_PYTHON", unset = "")
  if (!nzchar(python)) python <- Sys.which("python3")
  if (!nzchar(python)) python <- Sys.which("python")
  if (!nzchar(python)) .de_fail("Motion export needs diagramengine[preview]. Set DIAGRAMENGINE_PYTHON.")
  input <- tempfile(); request <- tempfile(); output <- tempfile()
  on.exit(unlink(c(input, request, output)), add = TRUE)
  Save(document, input)
  options <- list(path = path, format = format, start = start, stop = stop, fps = fps, width = width,
                  height = height, parameters = parameters, signals = signals, channel = channel,
                  ffmpeg = ffmpeg, timeout = timeout)
  writeLines(enc2utf8(.de_json(options)), request, useBytes = TRUE)
  status <- system2(python, shQuote(c("-m", "diagramengine._motion_export_bridge", input, request)),
                    stdout = output, stderr = output, timeout = ceiling(timeout) + 10)
  if (!identical(status, 0L)) {
    detail <- paste(readLines(output, warn = FALSE, encoding = "UTF-8"), collapse = " ")
    if (startsWith(detail, "DIAGRAMENGINE:")) stop(detail, call. = FALSE)
    .de_fail(paste("Motion export refused:", detail))
  }
  invisible(path)
}
