.de_motion_names <- c("MotionClock", "MotionPlaybackSegment", "MotionExposure", "MotionKeyframe", "MotionVariable", "MotionSignal", "MotionEvent", "MotionExpression",
                      "MotionTrack", "MotionTimeline", "WithMotion", "EvaluateMotion", "SampleMotionSignal",
                      "ExportMotion", "SliderCrank", "CamLift", "FixedJoint", "RevoluteJoint",
                      "PrismaticJoint", "FourBar")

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

FixedJoint <- function(parent_x, parent_y, parent_angle, offset_x, offset_y,
                       local_angle = 0, component = "x") {
  MotionExpression("fixed-joint", component, parent_x, parent_y, parent_angle, offset_x, offset_y, local_angle)
}

RevoluteJoint <- function(angle, anchor_x, anchor_y, offset_x = 0, offset_y = 0, component = "x") {
  MotionExpression("revolute-joint", component, angle, anchor_x, anchor_y, offset_x, offset_y)
}

PrismaticJoint <- function(displacement, axis_angle, anchor_x, anchor_y, component = "x") {
  MotionExpression("prismatic-joint", component, displacement, axis_angle, anchor_x, anchor_y)
}

FourBar <- function(angle, ground_length, crank_length, coupler_length, rocker_length,
                    assembly = "open", component = "rocker_pin_x") {
  MotionExpression("four-bar", component, assembly, angle, ground_length, crank_length,
                   coupler_length, rocker_length)
}

MotionTrack <- function(kind, target, property, keyframes = list(), expression = NULL,
                        interpolation = "linear", prefix = "", suffix = "", decimals = 0L) {
  list(kind = kind, target = target, property = property, keyframes = unname(keyframes),
       expression = expression, interpolation = interpolation, prefix = prefix, suffix = suffix, decimals = decimals)
}

MotionClock <- function(parameter, reference) {
  structure(list(parameter = parameter, reference = reference), class = "diagramengine_motion_clock")
}

MotionTimeline <- function(duration, tracks = list(), parameters = list(), signals = list(), events = list(),
                           fps = 60L, rate = 1, loop = FALSE, clock = NULL) {
  value <- list(version = 1L, duration = duration, tracks = unname(tracks), parameters = unname(parameters),
                signals = unname(signals), events = unname(events), fps = fps, rate = rate, loop = loop)
  if (!is.null(clock)) {
    if (!inherits(clock, "diagramengine_motion_clock")) .de_fail("Use the named MotionClock constructor")
    value$clock <- unclass(clock)
  }
  structure(value, class = "diagramengine_motion_timeline")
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

SampleMotionSignal <- function(name, times, signal_function, interpolation = "linear") {
  if (!is.function(signal_function)) .de_fail("SampleMotionSignal requires a function")
  if (length(times) < 1L || length(times) > 4096L) .de_fail("SampleMotionSignal accepts one to 4096 timestamps")
  MotionSignal(name, lapply(times, function(time) MotionKeyframe(time, signal_function(time))), interpolation)
}

MotionPlaybackSegment <- function(seconds, rate = 1, parameters = NULL) {
  structure(list(seconds = seconds, rate = rate, parameters = parameters), class = "diagramengine_motion_segment")
}

MotionExposure <- function(shutter = .5, samples = 5L, sharp_text = TRUE, hold_cues = FALSE) {
  structure(list(shutter = shutter, samples = samples, sharp_text = sharp_text, hold_cues = hold_cues),
            class = "diagramengine_motion_exposure")
}

ExportMotion <- function(document, path, format = NULL, start = 0, stop = NULL, fps = NULL,
                         width = 1280L, height = 720L, parameters = NULL, signals = NULL,
                         channel = NULL, ffmpeg = NULL, timeout = 60, playback = NULL, exposure = NULL) {
  if (!is.numeric(timeout) || length(timeout) != 1L || !is.finite(timeout) || timeout <= 0 || timeout > 240)
    .de_fail("Motion export timeout must be positive and at most 240 seconds")
  if (!is.null(playback)) {
    if (!is.list(playback) || !all(vapply(playback, inherits, logical(1), "diagramengine_motion_segment")))
      .de_fail("Use a list of named MotionPlaybackSegment constructors")
    playback <- lapply(unname(playback), unclass)
  }
  if (!is.null(exposure) && !inherits(exposure, "diagramengine_motion_exposure"))
    .de_fail("Use the named MotionExposure constructor")
  python <- Sys.getenv("DIAGRAMENGINE_PYTHON", unset = "")
  if (!nzchar(python)) python <- Sys.which("python3")
  if (!nzchar(python)) python <- Sys.which("python")
  if (!nzchar(python)) .de_fail("Motion export needs diagramengine[preview]. Set DIAGRAMENGINE_PYTHON.")
  input <- tempfile(); request <- tempfile(); output <- tempfile()
  on.exit(unlink(c(input, request, output)), add = TRUE)
  Save(document, input)
  options <- list(path = path, format = format, start = start, stop = stop, fps = fps, width = width,
                  height = height, parameters = parameters, signals = signals, channel = channel,
                  ffmpeg = ffmpeg, timeout = timeout, playback = playback, exposure = unclass(exposure))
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
