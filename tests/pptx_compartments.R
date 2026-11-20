library(DiagramEngine)

args <- commandArgs(trailingOnly=TRUE)
target <- if (length(args)) args[[1L]] else tempfile(fileext=".pptx")
card <- NodeContentParams(kind="service", details="Review record", footer="Signed")
document <- Diagram(list(
  Node(1, "Request", NodeParams=NodeParams(x=0, y=0, width=210, height=160), NodeContentParams=card),
  Node("1", "Review", NodeParams=NodeParams(x=240, y=0, width=210, height=160), NodeContentParams=card)
))
Export(document, target)
xml <- paste(readLines(unz(target, "ppt/slides/slide1.xml"), warn=FALSE), collapse="")
matches <- regmatches(xml, gregexpr('<p:cNvPr id="[0-9]+" name="[^"]*"', xml))[[1L]]
names <- sub('^<p:cNvPr id="[0-9]+" name="([^"]*)"$', '\\1', matches)
dividers <- names[startsWith(names, "DE compartment divider ")]
expected <- outer(c("details", "footer"), c("n:1", "s:1"),
                  function(role, identity) paste("DE compartment divider", role, identity))
stopifnot(length(dividers)==4L, setequal(dividers, expected), !anyDuplicated(names))

compact_style <- NodeStyleParams(font_family="Arial", font_size=9, border_width=1)
compact_content <- NodeContentParams(kind="uml-class", details="+ property\n...", footer="+ method\n...")
compact <- function(height) Diagram(list(
  Node("IO", "I/O class", NodeParams=NodeParams(x=0, y=0, width=59, height=height),
       NodeStyleParams=compact_style, NodeContentParams=compact_content)
), id="compact-card-fixture")
compact_path <- tempfile(fileext=".pptx")
small <- compact(74)
Export(small, compact_path)
compact_xml <- paste(readLines(unz(compact_path, "ppt/slides/slide1.xml"), warn=FALSE), collapse="")
stopifnot(identical(Inspect(small), Inspect(compact(74))),
          lengths(regmatches(compact_xml, gregexpr("<a:noAutofit/>", compact_xml, fixed=TRUE)))==3L,
          grepl('sz="675"', compact_xml, fixed=TRUE),
          grepl('<a:spcPts val="945"/>', compact_xml, fixed=TRUE))
refusal <- tryCatch(Export(compact(54), tempfile(fileext=".pptx")), error=conditionMessage)
stopifnot(is.character(refusal), grepl("Technical compartments exceed node height", refusal, fixed=TRUE))
