\name{SelectSourcePublication}
\alias{SelectSourcePublication}
\alias{SourceDeliveryParams}
\title{Select an editable source publication using rendered review}
\usage{
SourceDeliveryParams(max_candidates = 4L, refinement_passes = 1L,
                     max_review_pages = 200L, redesign_trials = 4L,
                     objective = "balanced")

SelectSourcePublication(document, PublicationParams = NULL, SourceDeliveryParams = NULL,
                        previous = NULL, channel = NULL, evidence = NULL,
                        node = "node", timeout = 120, reviewed = NULL, decisions = NULL)
}
\arguments{
  \item{document}{One native source diagram or a path accepted by \code{Open}.}
  \item{PublicationParams}{Optional named publication frame.}
  \item{SourceDeliveryParams}{Optional settings from the named constructor.}
  \item{previous}{Optional previous native publication to reconcile and review.}
  \item{reviewed}{Optional separately edited source diagram or file, used with \code{previous}.}
  \item{decisions}{Decoded publication choice file or a list of current conflict choices, as in \code{RefreshPublication}.}
  \item{max_candidates}{Maximum generation candidates from 1 through 5, including the whole-source candidate.}
  \item{refinement_passes}{Maximum targeted refinement passes from 0 through 3.}
  \item{max_review_pages}{Maximum rendered page trials from 1 through 500.}
  \item{redesign_trials}{Maximum structural redesign attempts from 0 through 4. Zero skips structural redesign trials.}
  \item{objective}{\code{"balanced"} uses the general visual review. \code{"briefing"} favors readable opening views at the requested size. \code{"trace"} favors shorter navigation to editable relationships. \code{"flow"} favors an overview that displays declared directed relationships in order. Exactness and rendered quality checks apply to all objectives.}
  \item{channel}{Headless browser channel. Use \code{"chrome"}, \code{"msedge"}, or \code{NULL} for the configured or installed Playwright browser.}
  \item{evidence}{Optional new directory under an existing parent for review artifacts.}
  \item{node}{Node.js 18 or later executable.}
  \item{timeout}{Positive review time budget in seconds, at most 120.}
}
\description{Compare editable source publications using their rendered pages. The source graph and the original records in the selected native publication stay exact.}
\details{Uses an installed Python \code{diagramengine[preview]} environment with a compatible headless browser. Set \env{DIAGRAMENGINE_PYTHON} to the interpreter, and optionally \env{DIAGRAMENGINE_PREVIEW_CHANNEL} to the desired browser channel. Existing source indexing, decomposition and ordinary composition do not require this browser review.}
\value{SourceDeliveryParams returns the typed settings. SelectSourcePublication returns a list containing the editable native \code{publication} and a separate \code{review} report.}
