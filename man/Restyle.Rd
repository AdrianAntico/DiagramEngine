\name{Restyle}
\alias{Restyle}
\alias{DesignParams}
\alias{TypographyParams}
\alias{DesignSpacingParams}
\title{Apply a reusable visual design to native diagrams}
\usage{
TypographyParams(body_size = 16, scale = 1.2, font_family = NULL,
                 heading_family = NULL, annotation_family = NULL,
                 body_weight = 600L, heading_weight = 700L)

DesignSpacingParams(gap = NULL, rank_gap = NULL, padding = NULL, header = NULL)

DesignParams(theme = NULL, node_style = NULL, group_style = NULL,
             note_style = NULL, technical_style = NULL,
             edge_style = NULL, section_style = NULL, reference_style = NULL,
             typography = NULL, spacing = NULL)

Restyle(document, design, preserve_nodes = list(), preserve_edges = list(),
        preserve_original = TRUE)
}
\arguments{
\item{document}{A native diagram, a multi-page diagram document, or its saved path.}
\item{design}{A value from \code{DesignParams()}.}
\item{theme}{An optional \code{ThemeParams()} record.}
\item{node_style}{An optional \code{NodeStyleParams()} record for plain nodes other than groups and notes.}
\item{group_style}{An optional \code{NodeStyleParams()} record for group nodes.}
\item{note_style}{An optional \code{NodeStyleParams()} record for note nodes.}
\item{technical_style}{An optional \code{NodeStyleParams()} record for nodes with declared technical or BPMN content.}
\item{edge_style}{An optional \code{EdgeStyleParams()} record for connectors.}
\item{section_style, reference_style}{Optional native styles for publication section and reference cards.}
\item{typography}{An optional \code{TypographyParams()} scale applied over native styles.}
\item{spacing}{Optional \code{DesignSpacingParams()} values for native layout operations.}
\item{body_size}{Native font size for ordinary node labels. Derived sizes must fit the native node and connector ranges.}
\item{scale}{Step ratio from 1 through 2. Root group and section labels use two steps up, nested groups and technical content one step up, and notes, references and captions one step down.}
\item{font_family, heading_family, annotation_family}{Optional literal font family lists. Specialized roles fall back to the profile's body family, and a missing family retains the stored style choice.}
\item{body_weight, heading_weight}{Native node font weights for ordinary and annotation roles, and headings. Connector captions use the renderer's ordinary weight.}
\item{gap, rank_gap, padding, header}{Optional native sibling gap, rank gap, group padding and group header allowance.}
\item{preserve_original}{Keep an indexed multi-scale publication's original appendix exact.}
\item{preserve_nodes, preserve_edges}{Distinct existing identities whose stored style records are protected. Use a list for mixed string and numeric identities. Protection is page-local.}
}
\description{Apply named theme and role-style records in one detached native result.}
\details{A supplied role replaces that role's complete style record. Typography then updates only font fields and leaves the other style fields intact. Preserving an identity keeps its stored style record, whose inherited presentation follows the applied theme. Spacing updates the corresponding native layout settings for explicit arrangement and editing operations. Restyle preserves geometry, labels, typed connectivity, semantic content and supplied metadata. Apply a system to a whole multi-page document, or restyle individual pages for page-local protection.}
\value{A design configuration or detached editable native diagram or document.}
