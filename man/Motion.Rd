\name{Motion}
\alias{MotionKeyframe}
\alias{MotionVariable}
\alias{MotionSignal}
\alias{MotionEvent}
\alias{MotionExpression}
\alias{MotionTrack}
\alias{MotionTimeline}
\alias{WithMotion}
\alias{EvaluateMotion}
\alias{SampleMotionSignal}
\alias{ExportMotion}
\alias{SliderCrank}
\alias{CamLift}
\title{Author and sample native diagram motion}
\description{Attach a data-only timeline to a native diagram. The same timeline drives arbitrary-time
evaluation, playback in Diagram Studio and standalone HTML, and deterministic frame exports.}
\usage{
MotionKeyframe(time, value)
MotionVariable(name, value, minimum, maximum, label = "", unit = "")
MotionSignal(name, keyframes, interpolation = "linear")
MotionEvent(name, time, label = "")
MotionExpression(operation, ...)
SliderCrank(angle, crank_radius, rod_length, component = "piston_displacement")
CamLift(angle, opening, duration, peak, period = 2 * pi)
MotionTrack(kind, target, property, keyframes = list(), expression = NULL,
            interpolation = "linear", prefix = "", suffix = "", decimals = 0L)
MotionTimeline(duration, tracks = list(), parameters = list(), signals = list(),
               events = list(), fps = 60L, rate = 1, loop = FALSE)
WithMotion(document, MotionTimeline, node = "node", timeout = 60)
EvaluateMotion(document, time, parameters = NULL, signals = NULL,
               node = "node", timeout = 60)
SampleMotionSignal(name, times, fun, interpolation = "linear")
ExportMotion(document, path, format = NULL, start = 0, stop = NULL, fps = NULL,
             width = 1280L, height = 720L, parameters = NULL, signals = NULL,
             channel = NULL, ffmpeg = NULL, timeout = 60)
}
\arguments{
 \item{time, times, duration, start, stop}{Time values in seconds. For \code{CamLift}, duration is the opening interval in radians.}
 \item{value}{Default, sampled, or illustrated value. Geometry uses lists of coordinate pairs.}
 \item{name, label, unit}{Stable identifier, readable label, and optional display unit.}
 \item{minimum, maximum}{Finite inclusive bounds for a live parameter.}
 \item{keyframes}{Ordered list of \code{MotionKeyframe} records.}
 \item{interpolation}{\code{"linear"} or \code{"step"}. Text and visibility keyframes require step interpolation.}
 \item{operation, ...}{Allowlisted expression operator and its operands.}
 \item{angle, opening, period}{Angles in radians.}
 \item{crank_radius, rod_length, peak}{Consistent length units for the crank, rod and peak follower lift.}
 \item{component}{Slider-crank result. Use \code{"pin_lateral"}, \code{"pin_axial"}, \code{"piston_axial"},
 \code{"piston_displacement"}, \code{"rod_angle"}, or \code{"rod_axial"}. The rod angle is in radians.}
 \item{kind, target, property}{Object kind, original typed identity, and the property to sample.}
 \item{expression}{A literal or an expression built with \code{MotionExpression}.}
 \item{prefix, suffix, decimals}{Formatting applied to a numeric \code{"value"} indicator.}
 \item{tracks, events}{Lists of tracks and data-only timeline cues.}
 \item{parameters, signals}{Declarations in \code{MotionTimeline} and named overrides when evaluating or exporting.}
 \item{fps, rate, loop}{Frame step rate, initial playback speed, and repeat behavior. In MP4 export, \code{fps} sets the output sampling rate.}
 \item{document}{One editable native diagram page.}
 \item{MotionTimeline}{A named timeline, or \code{NULL} to remove the timeline.}
 \item{node, timeout}{Node.js executable and operation time budget in seconds.}
 \item{fun}{Caller-owned R function sampled before saving. Only the samples are retained.}
 \item{path, format}{Output file and optional format. Motion frames use SVG, PNG or PDF. Motion clips use MP4.}
 \item{width, height}{Output dimensions in pixels.}
 \item{channel}{Optional installed Chrome or Edge channel for headless export.}
 \item{ffmpeg}{Optional path to FFmpeg with libx264 for MP4.}
}
\value{\code{WithMotion} returns a native diagram. \code{EvaluateMotion} returns the explicit time,
resolved parameters and signals, property changes, and reached cues. \code{ExportMotion} writes the
file and invisibly returns its path. The other functions construct declarative records.}
\examples{
\dontrun{
chart <- Diagram(list(Node("actuator", "Actuator")))
movement <- MotionTrack("node", "actuator", "x",
                         list(MotionKeyframe(0, 0), MotionKeyframe(2, 300)))
chart <- WithMotion(chart, MotionTimeline(2, tracks = list(movement)))
EvaluateMotion(chart, 0.5)
Export(chart, "actuator.html", mode = "reader")
}
}
