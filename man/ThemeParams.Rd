\name{ThemeParams}
\alias{ThemeParams}
\title{ThemeParams diagram authoring operation}
\description{Typed standalone diagram authoring and editing. See the installed Discover operation and repository docs/CONTRACT.md for model and lifecycle semantics.}
\usage{ThemeParams(mode = "paper", accent = NULL, background = NULL, foreground = NULL, muted = NULL, grid_color = NULL, font_family = "Inter,system-ui,sans-serif", node_background = NULL, selection_color = NULL) }
\arguments{
\item{mode}{Palette name. Choose paper, ink, holographic, glassmorphism, neon, hud, isometric, executive, scientific, or minimal-technical.}
\item{accent}{Typed accent value. See docs/API.md and schema.json for choices and bounds.}
\item{background}{Typed background value. See docs/API.md and schema.json for choices and bounds.}
\item{foreground}{Typed foreground value. See docs/API.md and schema.json for choices and bounds.}
\item{muted}{Typed muted value. See docs/API.md and schema.json for choices and bounds.}
\item{grid_color}{Typed grid color value. See docs/API.md and schema.json for choices and bounds.}
\item{font_family}{Typed font family value. See docs/API.md and schema.json for choices and bounds.}
\item{node_background}{Typed node background value. See docs/API.md and schema.json for choices and bounds.}
\item{selection_color}{Typed selection color value. See docs/API.md and schema.json for choices and bounds.}
}
\value{A typed configuration, native diagram, detached inspection, readable code, HTML or output path according to the operation. Update is immutable in R and Python.}
