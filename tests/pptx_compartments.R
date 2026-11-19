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
