\name{Motion}
\alias{MotionKeyframe}
\alias{MotionVariable}
\alias{MotionSignal}
\alias{MotionEvent}
\alias{MotionExpression}
\alias{MotionTrack}
\alias{MotionTimeline}
\alias{MotionClock}
\alias{MotionPlaybackSegment}
\alias{MotionExposure}
\alias{WithMotion}
\alias{EvaluateMotion}
\alias{SampleMotionSignal}
\alias{ExportMotion}
\alias{SliderCrank}
\alias{CamLift}
\alias{FixedJoint}
\alias{RevoluteJoint}
\alias{PrismaticJoint}
\alias{FourBar}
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
FixedJoint(parent_x, parent_y, parent_angle, offset_x, offset_y,
           local_angle = 0, component = "x")
RevoluteJoint(angle, anchor_x, anchor_y, offset_x = 0, offset_y = 0, component = "x")
PrismaticJoint(displacement, axis_angle, anchor_x, anchor_y, component = "x")
FourBar(angle, ground_length, crank_length, coupler_length, rocker_length,
        assembly = "open", component = "rocker_pin_x")
MotionTrack(kind, target, property, keyframes = list(), expression = NULL,
            interpolation = "linear", prefix = "", suffix = "", decimals = 0L)
MotionClock(parameter, reference)
MotionPlaybackSegment(seconds, rate = 1, parameters = NULL)
MotionExposure(shutter = .5, samples = 5L, sharp_text = TRUE, hold_cues = FALSE)
MotionTimeline(duration, tracks = list(), parameters = list(), signals = list(),
               events = list(), fps = 60L, rate = 1, loop = FALSE, clock = NULL)
WithMotion(document, MotionTimeline, node = "node", timeout = 60)
EvaluateMotion(document, time, parameters = NULL, signals = NULL,
               node = "node", timeout = 60)
SampleMotionSignal(name, times, signal_function, interpolation = "linear")
ExportMotion(document, path, format = NULL, start = 0, stop = NULL, fps = NULL,
             width = 1280L, height = 720L, parameters = NULL, signals = NULL,
             channel = NULL, ffmpeg = NULL, timeout = 60, playback = NULL,
             exposure = NULL)
}
\arguments{
 \item{time, times, duration, start, stop}{Time values in seconds. For \code{CamLift}, duration is the opening interval in radians.}
 \item{value}{Default, sampled, or illustrated value. Geometry uses lists of coordinate pairs.}
 \item{name, label, unit}{Stable identifier, readable label, and optional display unit.}
 \item{minimum, maximum}{Finite inclusive bounds for a live parameter.}
 \item{keyframes}{Ordered list of \code{MotionKeyframe} records.}
 \item{interpolation}{\code{"linear"} or \code{"step"}. Text and visibility keyframes require step interpolation.}
 \item{operation, ...}{Allowlisted expression operator and its operands.}
 \item{angle, opening, period, parent_angle, local_angle, axis_angle}{Angles in radians.}
 \item{crank_radius, rod_length, peak}{Consistent length units for the crank, rod and peak follower lift.}
 \item{parent_x, parent_y, anchor_x, anchor_y}{Supplied parent or anchor coordinates.}
 \item{offset_x, offset_y}{Rigid offset in the local joint coordinates.}
 \item{displacement}{Signed travel along the supplied prismatic axis.}
 \item{ground_length, crank_length, coupler_length, rocker_length}{Positive four-bar link lengths in consistent units.}
 \item{assembly}{Use \code{"open"} for the left-hand normal of the crank-to-rocker-pivot vector
 and \code{"crossed"} for the opposite side. An unreachable geometry or coincident centers refuse.}
 \item{component}{Use \code{"x"}, \code{"y"}, or \code{"rotation"} for a fixed, revolute, or prismatic
 joint. For a four-bar, use \code{"crank_pin_x"}, \code{"crank_pin_y"}, \code{"rocker_pin_x"},
 \code{"rocker_pin_y"}, \code{"coupler_angle"}, or \code{"rocker_angle"}. For a slider-crank use
 \code{"pin_lateral"}, \code{"pin_axial"}, \code{"piston_axial"}, \code{"piston_displacement"},
 \code{"rod_angle"}, or \code{"rod_axial"}. Result angles are in radians.}
 \item{kind, target, property}{Object kind, original typed identity, and the property to sample.}
 \item{expression}{A literal or an expression built with \code{MotionExpression}.}
 \item{prefix, suffix, decimals}{Formatting applied to a numeric \code{"value"} indicator.}
 \item{tracks, events}{Lists of tracks and data-only timeline cues.}
 \item{parameters, signals}{Declarations in \code{MotionTimeline} and named overrides when evaluating or exporting.}
 \item{fps, rate, loop}{Frame step rate, initial playback speed, and repeat behavior. In MP4 export, \code{fps} sets the output sampling rate.}
 \item{parameter, reference, clock}{A named nonnegative speed parameter, its positive reference
 value and the optional \code{MotionClock} binding. The clock affects future playback time and does
 not change an explicitly sampled pose.}
 \item{seconds, playback}{An interval in display seconds and an optional list of
 \code{MotionPlaybackSegment} intervals for MP4. The intervals retain phase and may override parameters.
 Omit \code{stop} for scheduled playback.}
 \item{shutter, samples, sharp_text, hold_cues, exposure}{Optional \code{MotionExposure} for MP4. The shutter
 is a fraction in (0, 1] of the output frame period, and samples is an integer from two to eight.
 Sharp text draws SVG text at the nominal sample time. Holding cues uses nominal-time fill, stroke,
 and visibility changes for each subframe.}
 \item{document}{One editable native diagram page.}
 \item{MotionTimeline}{A named timeline, or \code{NULL} to remove the timeline.}
 \item{node, timeout}{Node.js executable and operation time budget in seconds.}
 \item{signal_function}{Caller-owned R function sampled before saving. Only the samples are retained.}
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
